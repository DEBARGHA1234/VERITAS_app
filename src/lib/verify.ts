import { getDb, getSetting } from "./db";
import { canon } from "./digest";
import { HttpError } from "./http";
import { inclusionProof, leafHash, merkleRoot, verifyProof } from "./merkle";
import { verifyText } from "./sign";

export type CheckStatus = "PASS" | "FAIL" | "PARTIAL";

type CheckRow = { id: string; name: string; status: CheckStatus; detail: string };
type Ctx = {
  receiptId: string; receiptSig: string; quoteSig: string; platformPubKey: string | null;
  receiptPayload: { enclave_id: string; passport_digest: string; nonce: string; output_hash: string; signed_at: number };
  quotePayload: { mode: string; measurement: string; loaded_files: Array<{ path: string; sha256: string }>; receipt_pubkey: string; issued_at: number };
  nonceRow: { nonce: string; issued_at: number; consumed_by: string | null } | undefined;
  passport: { id: string; passport_digest: string; status: string; artifacts: string; log_index: number | null } | undefined;
  leaves: Array<{ idx: number; leaf_hash: string; payload: string }>;
};

const CHECKS: ReadonlyArray<{ id: string; name: string; run: (c: Ctx) => { status: CheckStatus; detail: string } }> = [
  { id: "1", name: "receipt_signature", run: (c) => verifyText(c.quotePayload.receipt_pubkey, `VERITAS-RECEIPT-v1\n${canon(c.receiptPayload)}`, c.receiptSig)
    ? { status: "PASS", detail: "Receipt Ed25519 signature verified with quote receipt_pubkey" } : { status: "FAIL", detail: "Receipt signature invalid" } },
  { id: "2", name: "quote_signature", run: (c) => c.quotePayload.mode === "SIMULATED" && c.platformPubKey && verifyText(c.platformPubKey, `VERITAS-QUOTE-SIM-v1\n${canon(c.quotePayload)}`, c.quoteSig)
    ? { status: "PASS", detail: "Quote verified with pinned SIMULATED platform key" } : { status: "FAIL", detail: "Quote signature or mode invalid" } },
  { id: "3", name: "nonce_freshness", run: (c) => {
    if (!c.nonceRow || c.nonceRow.consumed_by !== c.receiptId) return { status: "FAIL", detail: "Nonce missing or not consumed by this receipt" };
    const age = c.receiptPayload.signed_at - c.nonceRow.issued_at;
    return age >= 0 && age <= 60 ? { status: "PASS", detail: `Nonce fresh (${age}s <= 60s)` } : { status: "FAIL", detail: `Nonce stale or skewed (${age}s)` };
  } },
  { id: "4", name: "measurement_match", run: (c) => c.quotePayload.measurement === c.receiptPayload.passport_digest && c.passport?.status === "APPROVED" && c.passport.passport_digest === c.quotePayload.measurement
    ? { status: "PASS", detail: "Measurement matches APPROVED passport" } : { status: "FAIL", detail: "Measurement mismatch or passport not APPROVED" } },
  { id: "4b", name: "artifact_consistency", run: (c) => {
    if (!c.passport) return { status: "FAIL", detail: "No registered passport" };
    const arts = JSON.parse(c.passport.artifacts) as Record<string, { files: Array<{ path: string; sha256: string }> }>;
    const reg = new Set(Object.values(arts).flatMap((s) => s.files).map((f) => `${f.path}:${f.sha256}`));
    const loaded = new Set(c.quotePayload.loaded_files.map((f) => `${f.path}:${f.sha256}`));
    for (const k of loaded) if (!reg.has(k)) return { status: "FAIL", detail: `Unknown file loaded: ${k.split(":")[0]}` };
    for (const k of reg) if (!loaded.has(k)) return { status: "PARTIAL", detail: `Registered file missing: ${k.split(":")[0]}` };
    return { status: "PASS", detail: `${loaded.size} loaded files match passport` };
  } },
  { id: "5", name: "log_inclusion", run: (c) => {
    const idx = c.passport?.log_index;
    if (idx === null || idx === undefined) return { status: "FAIL", detail: "Passport not in Merkle log" };
    const leaf = c.leaves[idx];
    if (!leaf || leaf.leaf_hash !== leafHash(leaf.payload)) return { status: "FAIL", detail: "Log leaf missing or corrupted" };
    const hashes = c.leaves.map((l) => l.leaf_hash);
    return verifyProof(leaf.leaf_hash, idx, hashes.length, inclusionProof(hashes, idx), merkleRoot(hashes))
      ? { status: "PASS", detail: `Included at log index ${idx}` } : { status: "FAIL", detail: "Merkle inclusion proof failed" };
  } },
];

const agg = (rows: CheckRow[]): CheckStatus => rows.some((r) => r.status === "FAIL") ? "FAIL" : rows.some((r) => r.status === "PARTIAL") ? "PARTIAL" : "PASS";

export function verifyReceipt(receiptId: string) {
  const db = getDb();
  const r = db.prepare("SELECT * FROM receipts WHERE id = ?").get(receiptId) as { id: string; enclave_id: string; nonce: string; receipt: string; signature: string } | undefined;
  if (!r) throw new HttpError(404, "Receipt not found");
  const enc = db.prepare("SELECT passport_id, quote FROM enclaves WHERE id = ?").get(r.enclave_id) as { passport_id: string; quote: string } | undefined;
  if (!enc) throw new HttpError(404, "Enclave not found");
  const receiptPayload = JSON.parse(r.receipt) as Ctx["receiptPayload"];
  const q = JSON.parse(enc.quote) as { payload: Ctx["quotePayload"]; signature: string };
  const ctx: Ctx = {
    receiptId: r.id, receiptPayload, receiptSig: r.signature, quotePayload: q.payload, quoteSig: q.signature,
    platformPubKey: getSetting("platform_pubkey"),
    nonceRow: db.prepare("SELECT * FROM nonces WHERE nonce = ?").get(r.nonce) as Ctx["nonceRow"],
    passport: db.prepare("SELECT * FROM passports WHERE id = ?").get(enc.passport_id) as Ctx["passport"],
    leaves: db.prepare("SELECT idx, leaf_hash, payload FROM log_leaves ORDER BY idx ASC").all() as Ctx["leaves"],
  };
  const checks: CheckRow[] = CHECKS.map((c) => ({ id: c.id, name: c.name, ...c.run(ctx) }));
  const runtime_identity = agg(checks.slice(0, 4)), artifact_integrity = agg(checks.slice(4)), overall = agg(checks);
  const result = overall === "FAIL" ? "DENIED" : overall === "PARTIAL" ? "UNVERIFIED" : "PASS (simulated, Tier 0)";
  db.prepare("UPDATE receipts SET last_result = ?, last_verified_at = ? WHERE id = ?").run(result, new Date().toISOString(), receiptId);
  return { mode: "SIMULATED · Tier 0", result, runtime_identity, artifact_integrity, checks, not_evaluated: "Not evaluated: certificate and lineage, policy claims and ZK membership are not implemented in this app." };
}
