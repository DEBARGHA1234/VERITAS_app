"use client";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { ShaChip } from "@/components/ui/ShaChip";
import { apiJson } from "@/lib/client";
import { SLOT_NAMES, type SlotName } from "@/lib/slots";

type SlotItem = { status: string; reason?: string; digest: string | null; files: Array<{ path: string; sha256: string; size: number }> };
type PassportItem = { id: string; commit_sha: string; passport_digest: string; parent_digest: string | null; status: string; approved_by: string | null; log_index: number | null; artifacts: Record<SlotName, SlotItem> };
type VerifyOut = { digestMatch: boolean; signatureValid: boolean; merkleValid: boolean; treeSize: number; rootHash: string };
type AbsenceMap = Partial<Record<SlotName, { status: "not_applicable" | "intentionally_absent"; reason: string }>>;

function SlotGrid({ p, absences, setAbsences }: { p: PassportItem; absences: AbsenceMap; setAbsences: (fn: (a: AbsenceMap) => AbsenceMap) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 text-xs mb-3">
      {SLOT_NAMES.map((s) => {
        const item = p.artifacts[s];
        return (
          <div key={s} className="border border-border-plum rounded-lg p-2.5 bg-lav/30">
            <div className="flex justify-between font-semibold mb-1"><span>{s}</span><span>{item.files.length} files</span></div>
            {item.digest && <ShaChip sha={item.digest} />}
            {item.files.length === 0 && p.status === "PENDING_APPROVAL" && (
              <div className="flex flex-col gap-1.5 mt-1">
                <select aria-label={`${s} status`} value={absences[s]?.status ?? "not_applicable"} onChange={(e) => setAbsences((a) => ({ ...a, [s]: { status: e.target.value as "not_applicable" | "intentionally_absent", reason: a[s]?.reason ?? "" } }))} className="rounded border border-border-plum bg-white px-2 py-1"><option value="not_applicable">not_applicable</option><option value="intentionally_absent">intentionally_absent</option></select>
                <input placeholder="Reason required..." value={absences[s]?.reason ?? ""} onChange={(e) => setAbsences((a) => ({ ...a, [s]: { status: a[s]?.status ?? "not_applicable", reason: e.target.value } }))} className="rounded border border-border-plum bg-white px-2 py-1" />
              </div>
            )}
            {item.files.length === 0 && p.status === "APPROVED" && <p className="text-muted-plum">{item.status}: {item.reason}</p>}
          </div>
        );
      })}
    </div>
  );
}

function PassportActions({ p, ready, approver, absences, onUpdated }: { p: PassportItem; ready: boolean; approver: string; absences: AbsenceMap; onUpdated: () => void }) {
  const [ver, setVer] = useState<VerifyOut | null>(null);
  if (p.status === "PENDING_APPROVAL") {
    return <Button variant="primary" reason={ready ? undefined : "Enter approver name and a reason for every empty slot"} onClick={async () => { if (await apiJson(`/api/passports/${p.id}/approve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ approvedBy: approver, absences }) })) { toast.success("Passport approved"); onUpdated(); } }}>Approve and sign</Button>;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="secondary" onClick={async () => { const r = await apiJson<{ verification: VerifyOut }>(`/api/passports/${p.id}/verify`, { method: "POST" }); if (r) setVer(r.verification); }}>Verify</Button>
      {ver && <><Badge status={ver.digestMatch ? "PASS" : "FAIL"} label={`Digest: ${ver.digestMatch ? "PASS" : "FAIL"}`} /><Badge status={ver.signatureValid ? "PASS" : "FAIL"} label={`Ed25519: ${ver.signatureValid ? "PASS" : "FAIL"}`} /><Badge status={ver.merkleValid ? "PASS" : "FAIL"} label={`Merkle: ${ver.merkleValid ? "PASS" : "FAIL"}`} /></>}
    </div>
  );
}

function PassportCard({ p, repo, onUpdated }: { p: PassportItem; repo: string; onUpdated: () => void }) {
  const [approver, setApprover] = useState(""), [absences, setAbsences] = useState<AbsenceMap>({});
  const ready = approver.trim().length > 0 && SLOT_NAMES.filter((s) => p.artifacts[s].files.length === 0).every((s) => absences[s]?.reason.trim());
  return (
    <Card title={`Passport ${p.commit_sha.slice(0, 7)}`} actions={<Badge status={p.status} />}>
      <div className="flex flex-wrap gap-2 text-xs mb-3 items-center">
        <span>Commit:</span><ShaChip sha={p.commit_sha} href={`https://github.com/${repo}/commit/${p.commit_sha}`} />
        {p.passport_digest && <><span>Digest:</span><ShaChip sha={p.passport_digest} /></>}
        {p.parent_digest && <><span>Parent:</span><ShaChip sha={p.parent_digest} /></>}
        {p.log_index !== null && <span className="bg-lav px-2 py-0.5 rounded">Log #{p.log_index}</span>}
      </div>
      <SlotGrid p={p} absences={absences} setAbsences={setAbsences} />
      <div className="flex flex-wrap items-center gap-2">
        {p.status === "PENDING_APPROVAL" && <input placeholder="Approver name" value={approver} onChange={(e) => setApprover(e.target.value)} className="rounded-lg border border-border-plum px-3 py-1.5 text-sm" />}
        <PassportActions p={p} ready={ready} approver={approver} absences={absences} onUpdated={onUpdated} />
      </div>
    </Card>
  );
}

export function PassportsTab({ projectId, repo, defaultBranch }: { projectId: string; repo: string; defaultBranch: string }) {
  const [ref, setRef] = useState(defaultBranch), [passports, setPassports] = useState<PassportItem[]>([]), [log, setLog] = useState({ treeSize: 0, rootHash: "" }), [busy, setBusy] = useState(false);
  const reload = async () => { const d = await apiJson<{ passports: PassportItem[]; log: { treeSize: number; rootHash: string } }>(`/api/projects/${projectId}/passports`); if (d) { setPassports(d.passports); setLog(d.log); } };
  useEffect(() => { void apiJson<{ passports: PassportItem[]; log: { treeSize: number; rootHash: string } }>(`/api/projects/${projectId}/passports`).then((d) => { if (d) { setPassports(d.passports); setLog(d.log); } }); }, [projectId]);
  async function onCreate(e: FormEvent) { e.preventDefault(); setBusy(true); if (await apiJson(`/api/projects/${projectId}/passports`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ref }) }).finally(() => setBusy(false))) { toast.success("Candidate passport created"); await reload(); } }

  return (
    <div className="flex flex-col gap-4">
      <Card title="RFC 6962 Merkle Log"><div className="flex flex-wrap items-center justify-between gap-2 text-xs"><div className="flex items-center gap-2"><span>Tree size: <strong>{log.treeSize}</strong></span><span>Root:</span>{log.rootHash && <ShaChip sha={log.rootHash} />}</div><span className="text-muted-plum">Local demo key. Production use needs a KMS or HSM.</span></div></Card>
      <Card title="Create candidate passport"><form onSubmit={onCreate} className="flex flex-wrap items-end gap-3"><Field label="Git ref or commit SHA" htmlFor="passport-ref"><input id="passport-ref" required value={ref} onChange={(e) => setRef(e.target.value)} className="rounded-lg border border-border-plum px-3 py-1.5 text-sm" /></Field><Button type="submit" variant="primary" disabled={busy}>Create candidate</Button></form></Card>
      {passports.map((p) => <PassportCard key={p.id} p={p} repo={repo} onUpdated={() => void reload()} />)}
    </div>
  );
}
