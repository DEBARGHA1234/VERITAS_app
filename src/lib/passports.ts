import { randomUUID } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { inspectCommitArtifacts, loadCommitConfig, type SlotArtifacts } from "./artifacts";
import { getGitHubToken } from "./connectors/github";
import { getDb } from "./db";
import { passportDigest } from "./digest";
import { getEnv } from "./env";
import { ensureRepo, resolveCommit } from "./git";
import { HttpError } from "./http";
import { inclusionProof, leafHash, merkleRoot, verifyProof } from "./merkle";
import { loadOrCreateKeyPair, signText, verifyText } from "./sign";
import { AbsenceReasonSchema, SLOT_NAMES, type SlotName, type SlotStatus } from "./slots";

export const AbsenceMapSchema = z.partialRecord(
  z.enum(SLOT_NAMES),
  z.object({ status: AbsenceReasonSchema, reason: z.string().trim().min(1, "Reason is required") }),
);

type StoredSlot = { status: SlotStatus | "unassigned"; reason?: string; digest: string | null; files: SlotArtifacts["files"] };
type StoredArtifacts = Record<SlotName, StoredSlot>;

function toDigestMap(arts: StoredArtifacts): Record<SlotName, { digest: string | null; status: SlotStatus }> {
  const out = {} as Record<SlotName, { digest: string | null; status: SlotStatus }>;
  for (const s of SLOT_NAMES) {
    const cur = arts[s];
    if (cur.status === "unassigned") throw new HttpError(400, `Slot "${s}" has no files and requires an absence reason`);
    out[s] = { digest: cur.digest, status: cur.status };
  }
  return out;
}

export async function createCandidate(projectId: string, ref: string) {
  const db = getDb();
  const proj = db.prepare("SELECT repo FROM projects WHERE id = ?").get(projectId) as { repo: string } | undefined;
  if (!proj) throw new HttpError(404, "Project not found");
  const repoDir = await ensureRepo(proj.repo, getEnv().dataDir, getGitHubToken());
  const sha = await resolveCommit(repoDir, ref);
  const cfg = await loadCommitConfig(repoDir, sha);
  const inspected = await inspectCommitArtifacts(repoDir, sha, cfg.slots);
  const artifacts = Object.fromEntries(
    SLOT_NAMES.map((s) => [s, inspected[s].files.length > 0 ? inspected[s] : { status: "unassigned", digest: null, files: [] }]),
  ) as StoredArtifacts;
  const id = randomUUID();
  db.prepare("INSERT INTO passports (id, project_id, commit_sha, digest_scheme, passport_digest, artifacts, status) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(id, projectId, sha, "veritas-v2", "", JSON.stringify(artifacts), "PENDING_APPROVAL");
  return db.prepare("SELECT * FROM passports WHERE id = ?").get(id);
}

export function approvePassport(passportId: string, approvedBy: string, absences: z.infer<typeof AbsenceMapSchema>) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM passports WHERE id = ?").get(passportId) as { id: string; project_id: string; commit_sha: string; artifacts: string; status: string } | undefined;
  if (!row) throw new HttpError(404, "Passport not found");
  if (row.status !== "PENDING_APPROVAL") throw new HttpError(409, "Passport already approved");
  const arts = JSON.parse(row.artifacts) as StoredArtifacts;
  for (const s of SLOT_NAMES) {
    if (arts[s].files.length === 0) {
      const choice = absences[s];
      if (!choice) throw new HttpError(400, `Slot "${s}" requires not_applicable or intentionally_absent with a reason`);
      arts[s] = { status: choice.status, reason: choice.reason, digest: null, files: [] };
    }
  }
  const digest = passportDigest(toDigestMap(arts));
  const prev = db.prepare("SELECT passport_digest FROM passports WHERE project_id = ? AND status = 'APPROVED' ORDER BY approved_at DESC LIMIT 1").get(row.project_id) as { passport_digest: string } | undefined;
  const keyPair = loadOrCreateKeyPair(path.join(getEnv().dataDir, "keys"), "operator");
  const signature = signText(keyPair.privateKeyPem, digest);
  const approvedAt = new Date().toISOString();
  const leafPayload = JSON.stringify({ passport_id: row.id, passport_digest: digest, commit_sha: row.commit_sha, parent_digest: prev?.passport_digest ?? null, approved_by: approvedBy, approved_at: approvedAt });
  const lHash = leafHash(leafPayload);
  db.transaction(() => {
    const idxRow = db.prepare("SELECT COALESCE(MAX(idx), -1) + 1 AS nextIdx FROM log_leaves").get() as { nextIdx: number };
    db.prepare("INSERT INTO log_leaves (idx, leaf_hash, payload) VALUES (?, ?, ?)").run(idxRow.nextIdx, lHash, leafPayload);
    db.prepare("UPDATE passports SET passport_digest = ?, parent_digest = ?, artifacts = ?, status = 'APPROVED', approved_by = ?, approved_at = ?, signature = ?, log_index = ? WHERE id = ?")
      .run(digest, prev?.passport_digest ?? null, JSON.stringify(arts), approvedBy, approvedAt, signature, idxRow.nextIdx, row.id);
  })();
  return db.prepare("SELECT * FROM passports WHERE id = ?").get(row.id);
}

export async function verifyPassport(passportId: string) {
  const db = getDb();
  const row = db.prepare("SELECT p.*, pr.repo FROM passports p JOIN projects pr ON pr.id = p.project_id WHERE p.id = ?").get(passportId) as {
    id: string; repo: string; commit_sha: string; passport_digest: string; artifacts: string; signature: string | null; log_index: number | null;
  } | undefined;
  if (!row) throw new HttpError(404, "Passport not found");
  const repoDir = await ensureRepo(row.repo, getEnv().dataDir, getGitHubToken());
  const cfg = await loadCommitConfig(repoDir, row.commit_sha);
  const fresh = await inspectCommitArtifacts(repoDir, row.commit_sha, cfg.slots);
  const stored = JSON.parse(row.artifacts) as StoredArtifacts;
  const recomputed = passportDigest(Object.fromEntries(SLOT_NAMES.map((s) => [s, { digest: fresh[s].digest, status: fresh[s].files.length > 0 ? "present" : (stored[s].status === "unassigned" ? "not_applicable" : stored[s].status) }])) as Parameters<typeof passportDigest>[0]);
  const keyPair = loadOrCreateKeyPair(path.join(getEnv().dataDir, "keys"), "operator");
  const leaves = db.prepare("SELECT leaf_hash FROM log_leaves ORDER BY idx ASC").all() as Array<{ leaf_hash: string }>;
  const hashes = leaves.map((l) => l.leaf_hash);
  const rootHash = merkleRoot(hashes);
  const merkleValid = row.log_index !== null && Boolean(hashes[row.log_index]) && verifyProof(hashes[row.log_index], row.log_index, hashes.length, inclusionProof(hashes, row.log_index), rootHash);
  return {
    digestMatch: Boolean(row.passport_digest) && recomputed === row.passport_digest,
    signatureValid: Boolean(row.signature) && verifyText(keyPair.publicKeyPem, row.passport_digest, row.signature!),
    merkleValid, treeSize: hashes.length, rootHash, recomputed,
  };
}

export function listPassports(projectId: string) {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM passports WHERE project_id = ? ORDER BY rowid DESC").all(projectId) as Array<Record<string, unknown>>;
  const leaves = db.prepare("SELECT leaf_hash FROM log_leaves ORDER BY idx ASC").all() as Array<{ leaf_hash: string }>;
  return { passports: rows.map((r) => ({ ...r, artifacts: JSON.parse(String(r.artifacts)) })), log: { treeSize: leaves.length, rootHash: merkleRoot(leaves.map((l) => l.leaf_hash)) } };
}
