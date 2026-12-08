import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getGitHubToken, getRepoInfo } from "./connectors/github";
import { findVercelProject, getProdDeployment } from "./connectors/vercel";
import { getDb } from "./db";
import { lsRemoteHead } from "./git";
import { HttpError } from "./http";

const RepoSchema = z.string().regex(/^[\w.-]+\/[\w.-]+$/, "Must be owner/name or a GitHub URL");

type ProjectRow = {
  id: string; repo: string; default_branch: string; vercel_project_id: string | null;
  trusted_cmd_hash: string | null; head_sha: string | null; vercel_data: string | null; refreshed_at: string | null; created_at: string;
};

export function parseRepoInput(raw: string): string {
  const m = raw.trim().match(/^https?:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i);
  return RepoSchema.parse(m ? m[1] : raw.trim());
}

export async function refreshProject(id: string) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM projects WHERE id = ?").get(id) as ProjectRow | undefined;
  if (!row) throw new HttpError(404, "Project not found");
  const headSha = await lsRemoteHead(row.repo, `refs/heads/${row.default_branch}`, getGitHubToken());
  const vercelId = row.vercel_project_id ?? (await findVercelProject(row.repo).catch(() => null));
  const vercel = vercelId ? await getProdDeployment(vercelId).catch(() => null) : null;
  db.prepare("UPDATE projects SET head_sha = ?, vercel_project_id = ?, vercel_data = ?, refreshed_at = ? WHERE id = ?")
    .run(headSha, vercelId, vercel ? JSON.stringify(vercel) : null, new Date().toISOString(), id);
  return getProject(id);
}

export async function addProject(rawInput: string) {
  const repo = parseRepoInput(rawInput);
  const db = getDb();
  if (db.prepare("SELECT id FROM projects WHERE repo = ?").get(repo)) throw new HttpError(409, `Project ${repo} already exists`);
  const info = await getRepoInfo(repo);
  const vercelId = await findVercelProject(repo).catch(() => null);
  const id = randomUUID();
  db.prepare("INSERT INTO projects (id, repo, default_branch, vercel_project_id, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(id, repo, info.defaultBranch, vercelId, new Date().toISOString());
  return refreshProject(id);
}

const differs = (a: string | null | undefined, b: string | null | undefined) => Boolean(a && b && a !== b);

function enrichProject(p: ProjectRow) {
  const db = getDb();
  const scan = db.prepare("SELECT head_sha FROM scans WHERE project_id = ? AND status = 'completed' ORDER BY finished_at DESC LIMIT 1").get(p.id) as { head_sha: string } | undefined;
  const pass = db.prepare("SELECT commit_sha FROM passports WHERE project_id = ? AND status = 'APPROVED' ORDER BY approved_at DESC LIMIT 1").get(p.id) as { commit_sha: string } | undefined;
  const vercel = p.vercel_data ? (JSON.parse(p.vercel_data) as { uid: string; url: string; state: string; createdAt: string | null; commitSha: string | null }) : null;
  const lastScannedHead = scan?.head_sha ?? null;
  const latestCertifiedCommit = pass?.commit_sha ?? null;
  return {
    ...p, vercel, lastScannedHead, latestCertifiedCommit,
    headMoved: differs(p.head_sha, lastScannedHead),
    headDiffersFromCertified: differs(p.head_sha, latestCertifiedCommit),
    deployedDiffersFromCertified: differs(vercel?.commitSha, latestCertifiedCommit),
  };
}

export function listProjects() {
  const rows = getDb().prepare("SELECT * FROM projects ORDER BY created_at DESC").all() as ProjectRow[];
  return rows.map(enrichProject);
}

export function getProject(id: string) {
  const item = listProjects().find((p) => p.id === id);
  if (!item) throw new HttpError(404, "Project not found");
  return item;
}

export function removeProject(id: string): void {
  if (getDb().prepare("DELETE FROM projects WHERE id = ?").run(id).changes === 0) throw new HttpError(404, "Project not found");
}

export function trustProbeCommand(id: string, cmdHash: string): void {
  if (getDb().prepare("UPDATE projects SET trusted_cmd_hash = ? WHERE id = ?").run(cmdHash, id).changes === 0) throw new HttpError(404, "Project not found");
}
