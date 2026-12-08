import { execFile } from "node:child_process";
import { randomInt } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { inspectCommitArtifacts } from "../artifacts";
import { impactedClaims, type ClaimSpec, type VeritasConfig } from "../claims";
import { createWorktree, removeWorktree } from "../git";
import { SLOT_NAMES, type SlotName } from "../slots";
import { clopperPearsonUpper, requiredZeroFlipN } from "../stats";
import { createPhaseRecorder } from "../timing";

const execFileAsync = promisify(execFile);

export const ShadowOptionsSchema = z.object({
  mode: z.enum(["A", "B"]).default("A"),
  epsilon: z.number().gt(0).lt(1).default(0.01),
  delta: z.number().gt(0).lt(1).default(0.05),
});
export type ShadowOptions = z.infer<typeof ShadowOptionsSchema>;

const ProbeLineSchema = z.object({ id: z.string().min(1), claim: z.string().min(1), slice: z.string().default("default"), output: z.string() });
type ProbeLine = z.infer<typeof ProbeLineSchema>;

export type ShadowResult = {
  changedSlots: SlotName[];
  declaredClaims: string[];
  probeConfigured: boolean;
  probeNote: string | null;
  claims: Array<{
    id: string; name: string; declared: boolean; safetyCritical: boolean;
    n: number; k: number; unpaired: number; upperBound: number | null; epsilon: number;
    measuredStatus: "NO_PROBES" | "UNAFFECTED" | "AFFECTED_OR_INCONCLUSIVE";
    decision: "REAUDIT" | "INHERITED" | "SAFE"; reason: string;
  }>;
  probeDiffs: Array<{ id: string; claim: string; slice: string; baseOutput: string | null; headOutput: string | null; flip: boolean; unpaired: boolean }>;
};

async function runProbe(dir: string, sha: string, refLabel: string, cmd: string[], timeoutSec: number): Promise<ProbeLine[]> {
  let stdout = "";
  try {
    const res = await execFileAsync(cmd[0], cmd.slice(1), {
      cwd: dir, timeout: timeoutSec * 1000, maxBuffer: 10 * 1024 * 1024,
      env: { NODE_ENV: process.env.NODE_ENV ?? "production", PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? process.env.USERPROFILE ?? "", VERITAS_REF: refLabel, VERITAS_SHA: sha },
    });
    stdout = res.stdout;
  } catch (err) {
    const e = err as { stderr?: string; message?: string };
    throw new Error(`Probe (${refLabel}) failed: ${(e.stderr || e.message || "error").trim().slice(-400)}`);
  }
  return stdout.split(/\r?\n/).filter((l) => l.trim().length > 0).map((line, i) => {
    try { return ProbeLineSchema.parse(JSON.parse(line)); }
    catch (err) { throw new Error(`Invalid probe JSON on line ${i + 1} (${refLabel}): ${(err as Error).message}`); }
  });
}

function pairProbes(baseLines: ProbeLine[], headLines: ProbeLine[]): ShadowResult["probeDiffs"] {
  const bMap = new Map(baseLines.map((l) => [l.id, l]));
  const hMap = new Map(headLines.map((l) => [l.id, l]));
  return [...new Set([...bMap.keys(), ...hMap.keys()])].map((id) => {
    const b = bMap.get(id), h = hMap.get(id), unpaired = !b || !h;
    return { id, claim: (h ?? b)!.claim, slice: (h ?? b)!.slice, baseOutput: b?.output ?? null, headOutput: h?.output ?? null, flip: !unpaired && b.output.trim() !== h.output.trim(), unpaired };
  });
}

function pickDecision(declared: boolean, invariant: boolean, measured: string, eligibleB: boolean, mode: "A" | "B"): { decision: "REAUDIT" | "INHERITED" | "SAFE"; reason: string } {
  if (invariant) return { decision: "REAUDIT", reason: "invariant" };
  if (!declared) return measured === "AFFECTED_OR_INCONCLUSIVE" ? { decision: "REAUDIT", reason: "measured" } : { decision: "SAFE", reason: "unaffected" };
  if (mode === "B" && eligibleB) return randomInt(10) === 0 ? { decision: "REAUDIT", reason: "spot-check" } : { decision: "INHERITED", reason: "inherited" };
  return { decision: "REAUDIT", reason: mode === "B" && measured === "AFFECTED_OR_INCONCLUSIVE" ? "inconclusive" : "declared" };
}

function decideClaim(id: string, spec: ClaimSpec, diffs: ShadowResult["probeDiffs"], ctx: { declared: boolean; invariant: boolean; kCount: number; options: ShadowOptions }): ShadowResult["claims"][number] {
  const mine = diffs.filter((d) => d.claim === id), paired = mine.filter((d) => !d.unpaired);
  const n = paired.length, k = paired.filter((d) => d.flip).length, unpaired = mine.length - n;
  const eps = spec.epsilon || ctx.options.epsilon;
  const upperBound = n > 0 ? clopperPearsonUpper(k, n, ctx.options.delta / ctx.kCount) : null;
  const measuredStatus = n === 0 ? "NO_PROBES" : upperBound! < eps ? "UNAFFECTED" : "AFFECTED_OR_INCONCLUSIVE";
  const eligibleB = measuredStatus === "UNAFFECTED" && n >= requiredZeroFlipN(eps, ctx.options.delta) && !spec.safetyCritical;
  const { decision, reason } = pickDecision(ctx.declared, ctx.invariant, measuredStatus, eligibleB, ctx.options.mode);
  return { id, name: spec.name, declared: ctx.declared, safetyCritical: spec.safetyCritical, n, k, unpaired, upperBound, epsilon: eps, measuredStatus, decision, reason };
}

export async function runShadow(params: {
  repoDir: string; baseSha: string; headSha: string; config: VeritasConfig;
  options: ShadowOptions; allowCommands: boolean; workBase: string;
}): Promise<{ result: ShadowResult; phases: Record<string, number> }> {
  const rec = createPhaseRecorder();
  const changedSlots = await rec.record("classify", async () => {
    const [b, h] = await Promise.all([inspectCommitArtifacts(params.repoDir, params.baseSha, params.config.slots), inspectCommitArtifacts(params.repoDir, params.headSha, params.config.slots)]);
    return SLOT_NAMES.filter((s) => b[s].digest !== h[s].digest);
  });
  const declaredClaims = await rec.record("declared", () => impactedClaims(changedSlots, params.config.claims));
  let probeDiffs: ShadowResult["probeDiffs"] = [];
  const probeConfigured = Boolean(params.config.probe);
  if (params.config.probe && params.allowCommands) {
    const cmd = params.config.probe.command, t = params.config.probe.timeoutSec;
    const bDir = await rec.record("worktrees", () => createWorktree(params.repoDir, params.workBase, params.baseSha));
    const hDir = await rec.record("worktrees", () => createWorktree(params.repoDir, params.workBase, params.headSha));
    try {
      const [bOut, hOut] = await rec.record("probe", () => Promise.all([runProbe(bDir, params.baseSha, "base", cmd, t), runProbe(hDir, params.headSha, "head", cmd, t)]));
      probeDiffs = pairProbes(bOut, hOut);
    } finally {
      await rec.record("worktrees", () => Promise.all([removeWorktree(params.repoDir, bDir), removeWorktree(params.repoDir, hDir)]));
    }
  }
  const claims = await rec.record("decide", () => {
    const kCount = Math.max(1, new Set(probeDiffs.filter((d) => !d.unpaired).map((d) => d.claim)).size);
    const invariant = changedSlots.includes("weights") || changedSlots.includes("adapter");
    return Object.entries(params.config.claims).map(([id, spec]) => decideClaim(id, spec, probeDiffs, { declared: declaredClaims.includes(id), invariant, kCount, options: params.options }));
  });
  const probeNote = !probeConfigured ? "Behavioral probes not configured: result equals the declared graph." : !params.allowCommands ? "Repo commands are disabled on this host." : null;
  return { result: { changedSlots, declaredClaims, probeConfigured, probeNote, claims, probeDiffs }, phases: rec.phases() };
}
