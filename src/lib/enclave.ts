import { execFile } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { inspectWorktreeArtifacts } from "./artifacts";
import { DEFAULT_CONFIG, mergeConfig, type VeritasConfig } from "./claims";
import { getDb, getSetting, setSetting } from "./db";
import { canon, passportDigest, sha256 } from "./digest";
import { getEnv } from "./env";
import { createWorktree, resolveCommit } from "./git";
import { HttpError } from "./http";
import { ephemeralKeyPair, loadOrCreateKeyPair, signText } from "./sign";

const g = globalThis as { __veritasEnclaveKeys?: Map<string, string> };
const receiptKeys = (g.__veritasEnclaveKeys ??= new Map<string, string>());

export function getPlatformPubKey(): string {
  const pinned = getSetting("platform_pubkey");
  if (pinned) return pinned;
  const pair = loadOrCreateKeyPair(path.join(getEnv().dataDir, "keys"), "platform");
  setSetting("platform_pubkey", pair.publicKeyPem);
  return pair.publicKeyPem;
}

function readWorktreeConfig(dir: string): VeritasConfig {
  const cfgPath = path.join(dir, "veritas.config.json");
  if (!existsSync(cfgPath)) return DEFAULT_CONFIG;
  return mergeConfig(JSON.parse(readFileSync(cfgPath, "utf8")));
}

function execRuntime(cmd: string[], cwd: string, input: string, timeoutSec: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(cmd[0], cmd.slice(1), {
      cwd, timeout: timeoutSec * 1000, maxBuffer: 1024 * 1024,
      env: { NODE_ENV: process.env.NODE_ENV ?? "production", PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? process.env.USERPROFILE ?? "" },
    }, (err, stdout, stderr) => {
      if (err) reject(new HttpError(500, `Runtime failed: ${(String(stderr) || err.message).trim().slice(-300)}`));
      else resolve(String(stdout));
    });
    child.stdin?.end(input);
  });
}

export async function startEnclave(passportId: string, ref?: string) {
  const db = getDb();
  const row = db.prepare("SELECT p.*, pr.repo FROM passports p JOIN projects pr ON pr.id = p.project_id WHERE p.id = ?").get(passportId) as { id: string; commit_sha: string; repo: string } | undefined;
  if (!row) throw new HttpError(404, "Passport not found");
  const env = getEnv();
  const repoDir = existsSync(row.repo) ? row.repo : path.join(env.dataDir, "repos", `${row.repo.replace("/", "__")}.git`);
  const targetRef = ref?.trim() || row.commit_sha;
  const commitSha = await resolveCommit(repoDir, targetRef);
  const id = randomUUID();
  const dir = await createWorktree(repoDir, path.join(env.dataDir, "work", "enclaves"), commitSha);
  const cfg = readWorktreeConfig(dir);
  const slots = await inspectWorktreeArtifacts(dir, cfg.slots);
  const digestInput = Object.fromEntries(Object.entries(slots).map(([k, v]) => [k, { digest: v.digest, status: v.status }])) as Parameters<typeof passportDigest>[0];
  const measurement = passportDigest(digestInput);
  const loaded_files = Object.values(slots).flatMap((s) => s.files).map((f) => ({ path: f.path, sha256: f.sha256 }));
  const ephem = ephemeralKeyPair();
  const platform = loadOrCreateKeyPair(path.join(env.dataDir, "keys"), "platform");
  setSetting("platform_pubkey", platform.publicKeyPem);
  const quotePayload = { mode: "SIMULATED", measurement, loaded_files, receipt_pubkey: ephem.publicKeyPem, issued_at: Math.floor(Date.now() / 1000) };
  const quote = JSON.stringify({ payload: quotePayload, signature: signText(platform.privateKeyPem, `VERITAS-QUOTE-SIM-v1\n${canon(quotePayload)}`), worktree: dir });
  const startedAt = new Date().toISOString();
  db.prepare("INSERT INTO enclaves (id, passport_id, ref, commit_sha, measurement, quote, started_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, passportId, targetRef, commitSha, measurement, quote, startedAt);
  receiptKeys.set(id, ephem.privateKeyPem);
  return { id, passport_id: passportId, ref: targetRef, commit_sha: commitSha, measurement, quote: quotePayload, started_at: startedAt, running: true };
}

export async function runInference(enclaveId: string, input: string, providedNonce?: string) {
  const env = getEnv();
  if (!env.allowRepoCommands) throw new HttpError(403, "Repo commands are disabled on this host");
  const privKey = receiptKeys.get(enclaveId);
  if (!privKey) throw new HttpError(409, "Enclave is stopped (ephemeral receipt key cleared)");
  const db = getDb();
  const enc = db.prepare("SELECT * FROM enclaves WHERE id = ?").get(enclaveId) as { id: string; measurement: string; quote: string } | undefined;
  if (!enc) throw new HttpError(404, "Enclave not found");
  const parsedQuote = JSON.parse(enc.quote) as { worktree: string };
  const cfg = readWorktreeConfig(parsedQuote.worktree);
  if (!cfg.runtime) throw new HttpError(400, "veritas.config.json defines no runtime.command");
  const nowSec = Math.floor(Date.now() / 1000);
  const nonce = providedNonce ?? randomBytes(32).toString("hex");
  if (providedNonce) {
    const nRow = db.prepare("SELECT consumed_by FROM nonces WHERE nonce = ?").get(providedNonce) as { consumed_by: string | null } | undefined;
    if (!nRow) throw new HttpError(400, "Unknown nonce");
    if (nRow.consumed_by) throw new HttpError(409, "Nonce already consumed");
  } else db.prepare("INSERT INTO nonces (nonce, issued_at, consumed_by) VALUES (?, ?, NULL)").run(nonce, nowSec);
  const stdout = await execRuntime(cfg.runtime.command, parsedQuote.worktree, input, cfg.runtime.timeoutSec);
  const receiptId = randomUUID();
  const signedAt = Math.floor(Date.now() / 1000);
  const payload = { enclave_id: enclaveId, passport_digest: enc.measurement, nonce, output_hash: sha256(stdout), signed_at: signedAt };
  const signature = signText(privKey, `VERITAS-RECEIPT-v1\n${canon(payload)}`);
  db.transaction(() => {
    const upd = db.prepare("UPDATE nonces SET consumed_by = ? WHERE nonce = ? AND consumed_by IS NULL").run(receiptId, nonce);
    if (upd.changes !== 1) throw new HttpError(409, "Nonce already consumed");
    db.prepare("INSERT INTO receipts (id, enclave_id, nonce, receipt, signature, output_hash, signed_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(receiptId, enclaveId, nonce, JSON.stringify(payload), signature, payload.output_hash, signedAt);
  })();
  return { receipt: { id: receiptId, payload, signature }, output: stdout };
}

export function isEnclaveRunning(enclaveId: string): boolean {
  return receiptKeys.has(enclaveId);
}
