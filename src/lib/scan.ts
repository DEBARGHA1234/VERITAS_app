import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { loadCommitConfig } from "./artifacts";
import { getGitHubToken } from "./connectors/github";
import { getDb } from "./db";
import { sha256 } from "./digest";
import { runLineByLine } from "./engines/lineByLine";
import { runShadow, ShadowOptionsSchema } from "./engines/shadow";
import { getEnv } from "./env";
import { diffCommits, ensureRepo, resolveCommit } from "./git";
import { HttpError } from "./http";
import { summarize, timed } from "./timing";

export const ScanOptionsSchema = z.object({
  baseRef: z.string().min(1), headRef: z.string().min(1),
  engines: z.array(z.enum(["lineByLine", "shadow"])).min(1),
  repeats: z.number().int().min(1).max(10).default(3),
  shadow: ShadowOptionsSchema.default({ mode: "A", epsilon: 0.01, delta: 0.05 }),
});
export type ScanOptions = z.infer<typeof ScanOptionsSchema>;

async function executeScan(scanId: string, repo: string, opts: ScanOptions) {
  const db = getDb(), env = getEnv();
  const setPhase = (phase: string) => db.prepare("UPDATE scans SET phase = ? WHERE id = ?").run(phase, scanId);
  try {
    setPhase("clone_and_fetch");
    const repoDir = await ensureRepo(repo, env.dataDir, getGitHubToken());
    const [baseSha, headSha] = await Promise.all([resolveCommit(repoDir, opts.baseRef), resolveCommit(repoDir, opts.headRef)]);
    setPhase("diff_setup");
    const { result: diff, ms: setupMs } = await timed(() => diffCommits(repoDir, baseSha, headSha));
    const cfg = await loadCommitConfig(repoDir, headSha);
    db.prepare("UPDATE scans SET base_sha = ?, head_sha = ?, setup_ms = ? WHERE id = ?").run(baseSha, headSha, setupMs, scanId);
    for (const engine of opts.engines) {
      for (let i = 0; i < opts.repeats; i++) {
        setPhase(`${engine} (${i + 1}/${opts.repeats})`);
        const { result: out, ms } = await timed<{ result: unknown; phases: Record<string, number> }>(() => engine === "lineByLine"
          ? runLineByLine({ repoDir, headSha, diff, config: cfg }).then((r) => ({ result: r, phases: { diff_inspect: 0 } }))
          : runShadow({ repoDir, baseSha, headSha, config: cfg, options: opts.shadow, allowCommands: env.allowRepoCommands, workBase: path.join(env.dataDir, "work", "scans") }));
        db.prepare("INSERT INTO scan_runs (scan_id, engine, run_index, total_ms, phases, cold) VALUES (?, ?, ?, ?, ?, ?)").run(scanId, engine, i, ms, JSON.stringify(out.phases), i === 0 ? 1 : 0);
        if (i === 0) db.prepare("INSERT OR REPLACE INTO scan_results (scan_id, engine, result) VALUES (?, ?, ?)").run(scanId, engine, JSON.stringify(out.result));
      }
    }
    db.prepare("UPDATE scans SET status = 'completed', phase = 'done', finished_at = ? WHERE id = ?").run(new Date().toISOString(), scanId);
  } catch (err) {
    db.prepare("UPDATE scans SET status = 'failed', error = ?, finished_at = ? WHERE id = ?").run((err as Error).message, new Date().toISOString(), scanId);
  }
}

export async function startScan(projectId: string, opts: ScanOptions): Promise<string> {
  const db = getDb(), env = getEnv();
  const proj = db.prepare("SELECT repo, trusted_cmd_hash FROM projects WHERE id = ?").get(projectId) as { repo: string; trusted_cmd_hash: string | null } | undefined;
  if (!proj) throw new HttpError(404, "Project not found");
  const repoDir = await ensureRepo(proj.repo, env.dataDir, getGitHubToken());
  const [baseSha, headSha] = await Promise.all([resolveCommit(repoDir, opts.baseRef), resolveCommit(repoDir, opts.headRef)]);
  const cfg = await loadCommitConfig(repoDir, headSha);
  if (opts.engines.includes("shadow") && cfg.probe && env.allowRepoCommands) {
    const cmdHash = sha256(JSON.stringify(cfg.probe.command));
    if (proj.trusted_cmd_hash !== cmdHash) throw new HttpError(403, `Trust gate required for probe command (${cmdHash.slice(0, 8)})`);
  }
  const scanId = randomUUID();
  const sysEnv = { node: process.version, platform: process.platform, cpus: os.cpus().length, repeats: opts.repeats };
  db.prepare("INSERT INTO scans (id, project_id, base_sha, head_sha, options, status, phase, env, started_at) VALUES (?, ?, ?, ?, ?, 'running', 'starting', ?, ?)")
    .run(scanId, projectId, baseSha, headSha, JSON.stringify(opts), JSON.stringify(sysEnv), new Date().toISOString());
  void executeScan(scanId, proj.repo, opts);
  return scanId;
}

export function getScanDetail(scanId: string) {
  const db = getDb();
  const scan = db.prepare("SELECT s.*, p.repo FROM scans s JOIN projects p ON p.id = s.project_id WHERE s.id = ?").get(scanId) as Record<string, unknown> | undefined;
  if (!scan) return null;
  const runs = db.prepare("SELECT engine, run_index, total_ms, phases, cold FROM scan_runs WHERE scan_id = ? ORDER BY engine, run_index").all(scanId) as Array<{ engine: string; run_index: number; total_ms: number; phases: string; cold: number }>;
  const results = db.prepare("SELECT engine, result FROM scan_results WHERE scan_id = ?").all(scanId) as Array<{ engine: string; result: string }>;
  const summaries: Record<string, ReturnType<typeof summarize>> = {};
  for (const eng of new Set(runs.map((r) => r.engine))) summaries[eng] = summarize(runs.filter((r) => r.engine === eng).map((r) => r.total_ms));
  return { ...scan, options: JSON.parse(String(scan.options)), env: JSON.parse(String(scan.env)), runs: runs.map((r) => ({ ...r, phases: JSON.parse(r.phases), cold: Boolean(r.cold) })), results: Object.fromEntries(results.map((r) => [r.engine, JSON.parse(r.result)])), summaries };
}
