import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { inspectCommitArtifacts } from "@/lib/artifacts";
import { mergeConfig } from "@/lib/claims";
import { closeDb, getDb } from "@/lib/db";
import { canon, passportDigest } from "@/lib/digest";
import { runInference, startEnclave } from "@/lib/enclave";
import { runLineByLine } from "@/lib/engines/lineByLine";
import { runShadow } from "@/lib/engines/shadow";
import { diffCommits, resolveCommit } from "@/lib/git";
import { leafHash } from "@/lib/merkle";
import { ephemeralKeyPair, loadOrCreateKeyPair, signText } from "@/lib/sign";
import { verifyReceipt } from "@/lib/verify";

const temps: string[] = [];
afterEach(() => {
  closeDb();
  delete process.env.VERITAS_DATA_DIR;
  delete process.env.VERITAS_ALLOW_REPO_COMMANDS;
  while (temps.length > 0) rmSync(temps.pop()!, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function makeFixtureRepo() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "veritas-repo-"));
  temps.push(dir);
  git(dir, "init");
  git(dir, "config", "core.autocrlf", "false");
  git(dir, "config", "user.email", "test@veritas.local");
  git(dir, "config", "user.name", "Veritas Test");
  mkdirSync(path.join(dir, "veritas"), { recursive: true });
  writeFileSync(path.join(dir, "prompt.txt"), "safe prompt\n");
  writeFileSync(path.join(dir, "config.yaml"), "threshold: 0.5\n");
  writeFileSync(path.join(dir, "veritas", "probe.js"), [
    'const fs = require("fs");',
    'const p = fs.readFileSync("prompt.txt", "utf8").trim();',
    'for (let i = 0; i < 60; i++) {',
    '  const out = p.includes("unsafe") && i < 5 ? "DENY" : "APPROVE";',
    '  console.log(JSON.stringify({ id: "p" + i, claim: "C4", slice: "all", output: out }));',
    '}',
    'for (let i = 0; i < 400; i++) console.log(JSON.stringify({ id: "c3-" + i, claim: "C3", slice: "all", output: "OK" }));',
    'if (process.env.VERITAS_REF === "head") console.log(JSON.stringify({ id: "extra", claim: "C1", slice: "all", output: "OK" }));',
  ].join("\n"));
  writeFileSync(path.join(dir, "veritas", "serve.js"), [
    'const fs = require("fs");',
    'const inp = fs.readFileSync(0, "utf8").trim();',
    'const cfg = fs.readFileSync("config.yaml", "utf8").trim();',
    'process.stdout.write(JSON.stringify({ inp, cfg }));',
  ].join("\n"));
  writeFileSync(path.join(dir, "veritas.config.json"), JSON.stringify({
    probe: { command: ["node", "veritas/probe.js"], timeoutSec: 15 },
    runtime: { command: ["node", "veritas/serve.js"], timeoutSec: 15 },
  }));
  git(dir, "add", ".");
  git(dir, "commit", "-m", "base");
  const baseSha = git(dir, "rev-parse", "HEAD");
  return { dir, baseSha };
}

describe("engines on real temporary git repos", () => {
  it("runs line-by-line and shadow engines with flips, unpaired probes, Mode B, and weights invariant", async () => {
    const { dir, baseSha } = makeFixtureRepo();
    writeFileSync(path.join(dir, "prompt.txt"), "unsafe prompt\n");
    writeFileSync(path.join(dir, "config.yaml"), "threshold: [broken\n");
    git(dir, "add", ".");
    git(dir, "commit", "-m", "head");
    const headSha = git(dir, "rev-parse", "HEAD");
    const cfg = mergeConfig({ probe: { command: ["node", "veritas/probe.js"], timeoutSec: 15 } });
    const diff = await diffCommits(dir, baseSha, headSha);
    const lbl = await runLineByLine({ repoDir: dir, headSha, diff, config: cfg });
    expect(lbl.totalPlaces).toBe(4);
    expect(lbl.syntaxErrors).toHaveLength(1);
    expect(lbl.syntaxErrors[0].file).toBe("config.yaml");

    const workBase = mkdtempSync(path.join(os.tmpdir(), "veritas-work-"));
    temps.push(workBase);
    const shA = await runShadow({ repoDir: dir, baseSha, headSha, config: cfg, options: { mode: "A", epsilon: 0.01, delta: 0.05 }, allowCommands: true, workBase });
    expect(shA.result.probeDiffs.some((d) => d.unpaired && d.id === "extra")).toBe(true);
    const c4 = shA.result.claims.find((c) => c.id === "C4")!;
    expect(c4.k).toBe(5);
    expect(c4.decision).toBe("REAUDIT");

    const shB = await runShadow({ repoDir: dir, baseSha, headSha, config: cfg, options: { mode: "B", epsilon: 0.01, delta: 0.05 }, allowCommands: true, workBase });
    const c3 = shB.result.claims.find((c) => c.id === "C3")!;
    expect(["INHERITED", "REAUDIT"]).toContain(c3.decision);
    if (c3.decision === "INHERITED") expect(c3.reason).toBe("inherited");

    writeFileSync(path.join(dir, "model.safetensors"), "weights");
    git(dir, "add", ".");
    git(dir, "commit", "-m", "weights");
    const wSha = git(dir, "rev-parse", "HEAD");
    const shW = await runShadow({ repoDir: dir, baseSha, headSha: wSha, config: cfg, options: { mode: "B", epsilon: 0.01, delta: 0.05 }, allowCommands: false, workBase });
    expect(shW.result.claims.every((c) => c.decision === "REAUDIT" && c.reason === "invariant")).toBe(true);
  });
});

describe("Tier 0 simulated enclave and verification", () => {
  async function setupApprovedPassport(repoDir: string, sha: string) {
    const dataDir = mkdtempSync(path.join(os.tmpdir(), "veritas-data-"));
    temps.push(dataDir);
    process.env.VERITAS_DATA_DIR = dataDir;
    process.env.VERITAS_ALLOW_REPO_COMMANDS = "1";
    const db = getDb();
    db.prepare("INSERT INTO projects (id, repo, default_branch, created_at) VALUES (?, ?, ?, ?)").run("p1", repoDir, "main", new Date().toISOString());
    const arts = await inspectCommitArtifacts(repoDir, sha);
    const digest = passportDigest(Object.fromEntries(Object.entries(arts).map(([k, v]) => [k, { digest: v.digest, status: v.status }])) as Parameters<typeof passportDigest>[0]);
    const payload = JSON.stringify({ passport_digest: digest, commit_sha: sha });
    db.prepare("INSERT INTO log_leaves (idx, leaf_hash, payload) VALUES (0, ?, ?)").run(leafHash(payload), payload);
    db.prepare("INSERT INTO passports (id, project_id, commit_sha, digest_scheme, passport_digest, artifacts, status, approved_by, approved_at, signature, log_index) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)")
      .run("pass1", "p1", sha, "veritas-v2", digest, JSON.stringify(arts), "APPROVED", "admin", new Date().toISOString(), "sig");
    return { db, digest };
  }

  it("passes valid flow and detects every tampering/mismatch failure mode", async () => {
    const { dir, baseSha } = makeFixtureRepo();
    const { db } = await setupApprovedPassport(dir, baseSha);
    const enc = await startEnclave("pass1");
    const inf = await runInference(enc.id, "hello");
    expect(JSON.parse(inf.output).inp).toBe("hello");
    const okReport = verifyReceipt(inf.receipt.id);
    expect(okReport.result).toBe("PASS (simulated, Tier 0)");

    // 1. Reused nonce -> 409
    await expect(runInference(enc.id, "again", inf.receipt.payload.nonce)).rejects.toMatchObject({ status: 409 });

    // 2. Tamper receipt field -> fails check 1
    const origReceipt = db.prepare("SELECT receipt FROM receipts WHERE id = ?").get(inf.receipt.id) as { receipt: string };
    const tampered = { ...JSON.parse(origReceipt.receipt), output_hash: "0".repeat(64) };
    db.prepare("UPDATE receipts SET receipt = ? WHERE id = ?").run(JSON.stringify(tampered), inf.receipt.id);
    expect(verifyReceipt(inf.receipt.id).checks.find((c) => c.id === "1")?.status).toBe("FAIL");
    db.prepare("UPDATE receipts SET receipt = ? WHERE id = ?").run(origReceipt.receipt, inf.receipt.id);

    // 3. Stale nonce > 60s -> fails check 3
    db.prepare("UPDATE nonces SET issued_at = issued_at - 120 WHERE nonce = ?").run(inf.receipt.payload.nonce);
    expect(verifyReceipt(inf.receipt.id).checks.find((c) => c.id === "3")?.status).toBe("FAIL");
    db.prepare("UPDATE nonces SET issued_at = issued_at + 120 WHERE nonce = ?").run(inf.receipt.payload.nonce);

    // 4. Quote signed by another key -> fails check 2
    const origEnc = db.prepare("SELECT quote FROM enclaves WHERE id = ?").get(enc.id) as { quote: string };
    const qObj = JSON.parse(origEnc.quote) as { payload: { loaded_files: Array<{ path: string; sha256: string }> }; signature: string };
    const badSig = signText(ephemeralKeyPair().privateKeyPem, `VERITAS-QUOTE-SIM-v1\n${canon(qObj.payload)}`);
    db.prepare("UPDATE enclaves SET quote = ? WHERE id = ?").run(JSON.stringify({ ...qObj, signature: badSig }), enc.id);
    expect(verifyReceipt(inf.receipt.id).checks.find((c) => c.id === "2")?.status).toBe("FAIL");

    // 5. Extra loaded file -> fails 4b; missing registered file -> PARTIAL 4b and UNVERIFIED
    const platPriv = loadOrCreateKeyPair(path.join(process.env.VERITAS_DATA_DIR!, "keys"), "platform").privateKeyPem;
    const extraPayload = { ...qObj.payload, loaded_files: [...qObj.payload.loaded_files, { path: "extra.bin", sha256: "f".repeat(64) }] };
    const extraQ = { ...qObj, payload: extraPayload, signature: signText(platPriv, `VERITAS-QUOTE-SIM-v1\n${canon(extraPayload)}`) };
    db.prepare("UPDATE enclaves SET quote = ? WHERE id = ?").run(JSON.stringify(extraQ), enc.id);
    expect(verifyReceipt(inf.receipt.id).checks.find((c) => c.id === "4b")?.status).toBe("FAIL");

    const missingPayload = { ...qObj.payload, loaded_files: qObj.payload.loaded_files.slice(0, 1) };
    const missingQ = { ...qObj, payload: missingPayload, signature: signText(platPriv, `VERITAS-QUOTE-SIM-v1\n${canon(missingPayload)}`) };
    db.prepare("UPDATE enclaves SET quote = ? WHERE id = ?").run(JSON.stringify(missingQ), enc.id);
    const partialReport = verifyReceipt(inf.receipt.id);
    expect(partialReport.checks.find((c) => c.id === "4b")?.status).toBe("PARTIAL");
    expect(partialReport.result).toBe("UNVERIFIED");

    // 6. Passport absent from log -> fails check 5
    db.prepare("UPDATE enclaves SET quote = ? WHERE id = ?").run(origEnc.quote, enc.id);
    db.prepare("UPDATE passports SET log_index = NULL WHERE id = 'pass1'").run();
    expect(verifyReceipt(inf.receipt.id).checks.find((c) => c.id === "5")?.status).toBe("FAIL");

    // 7. Enclave started from different ref -> fails checks 4 and 4b
    writeFileSync(path.join(dir, "prompt.txt"), "modified prompt\n");
    git(dir, "add", ".");
    git(dir, "commit", "-m", "other");
    const otherSha = await resolveCommit(dir, "HEAD");
    const enc2 = await startEnclave("pass1", otherSha);
    const inf2 = await runInference(enc2.id, "hi");
    const rep2 = verifyReceipt(inf2.receipt.id);
    expect(rep2.checks.find((c) => c.id === "4")?.status).toBe("FAIL");
    expect(rep2.checks.find((c) => c.id === "4b")?.status).toBe("FAIL");
  });
});
