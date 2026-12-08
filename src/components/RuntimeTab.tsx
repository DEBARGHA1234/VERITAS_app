"use client";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { ShaChip } from "@/components/ui/ShaChip";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { apiJson, downloadFile } from "@/lib/client";

type EnclaveItem = { id: string; passport_id: string; ref: string; commit_sha: string; measurement: string; running: boolean; started_at: string; quote: Record<string, unknown> };
type ReceiptItem = { id: string; enclave_id: string; output_hash: string; signed_at: number; last_result: string | null; payload: Record<string, unknown>; signature: string };
type VerifyReport = { mode: string; result: string; runtime_identity: string; artifact_integrity: string; checks: Array<{ id: string; name: string; status: string; detail: string }>; not_evaluated: string };

function EnclaveCard({ e }: { e: EnclaveItem }) {
  const [show, setShow] = useState(false);
  return (
    <div className="border border-border-plum rounded-lg p-3 text-xs flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><Badge status={e.running ? "RUNNING" : "STOPPED"} label={e.running ? "Running" : "Stopped"} /><span>SIMULATED · Tier 0</span><span>ref: <code>{e.ref}</code></span></div>
        <Button variant="ghost" onClick={() => setShow((s) => !s)}>{show ? "Hide quote" : "View quote"}</Button>
      </div>
      <div className="flex items-center gap-2"><span>Measurement:</span><ShaChip sha={e.measurement} /></div>
      {show && <pre className="bg-lav p-2 rounded overflow-x-auto text-[11px]">{JSON.stringify(e.quote, null, 2)}</pre>}
    </div>
  );
}

function VerifyPanel({ report }: { report: VerifyReport }) {
  return (
    <div className="mt-3 border border-border-plum rounded-lg p-3 bg-lav/40 flex flex-col gap-2 text-xs">
      <div className="flex flex-wrap items-center gap-2"><Badge status={report.result} label={report.result} /><Badge status={report.runtime_identity} label={`Runtime identity: ${report.runtime_identity}`} /><Badge status={report.artifact_integrity} label={`Artifact integrity: ${report.artifact_integrity}`} /></div>
      {report.checks.map((c) => <div key={c.id} className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded border border-border-plum"><span><strong>{c.id} {c.name}</strong>: {c.detail}</span><Badge status={c.status} /></div>)}
      <div className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded border border-dashed border-plum"><span><strong>6–8</strong> {report.not_evaluated}</span><Badge status="UNKNOWN" label="Not evaluated" /></div>
    </div>
  );
}

function StartEnclaveCard({ passports, enclaves, onStarted }: { passports: Array<{ id: string; commit_sha: string }>; enclaves: EnclaveItem[]; onStarted: (id: string) => void }) {
  const [passportId, setPassportId] = useState(""), [ref, setRef] = useState("");
  const selected = passportId || passports[0]?.id || "";
  async function submit(e: FormEvent) {
    e.preventDefault();
    const res = await apiJson<{ enclave: EnclaveItem }>("/api/runtime/enclaves", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passportId: selected, ref: ref || undefined }) });
    if (res) { toast.success("Simulated enclave started"); onStarted(res.enclave.id); }
  }
  return (
    <Card title="Start simulated enclave">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <Field label="Approved passport" htmlFor="enc-pass"><select id="enc-pass" value={selected} onChange={(e) => setPassportId(e.target.value)} className="rounded-lg border border-border-plum px-3 py-1.5 text-sm">{passports.map((p) => <option key={p.id} value={p.id}>{p.commit_sha.slice(0, 7)}</option>)}</select></Field>
        <Field label="Git ref (optional override)" htmlFor="enc-ref"><input id="enc-ref" placeholder="defaults to passport commit" value={ref} onChange={(e) => setRef(e.target.value)} className="rounded-lg border border-border-plum px-3 py-1.5 text-sm" /></Field>
        <Button type="submit" variant="primary" reason={selected ? undefined : "Approve a passport first"}>Start enclave</Button>
      </form>
      <div className="mt-4 flex flex-col gap-2">{enclaves.map((e) => <EnclaveCard key={e.id} e={e} />)}</div>
    </Card>
  );
}

function InferCard({ enclaves, allowCmd, selectedId, onChangeId, onDone }: { enclaves: EnclaveItem[]; allowCmd: boolean; selectedId: string; onChangeId: (id: string) => void; onDone: () => void }) {
  const [input, setInput] = useState(""), [output, setOutput] = useState<string | null>(null);
  const running = enclaves.filter((e) => e.running), eid = selectedId || running[0]?.id || "";
  async function submit(e: FormEvent) {
    e.preventDefault();
    const res = await apiJson<{ output: string }>("/api/runtime/infer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enclaveId: eid, input }) });
    if (res) { setOutput(res.output); toast.success("Inference receipt signed"); onDone(); }
  }
  return (
    <Card title="Run inference (SIMULATED · Tier 0)">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Running enclave" htmlFor="inf-enc"><select id="inf-enc" value={eid} onChange={(e) => onChangeId(e.target.value)} className="rounded-lg border border-border-plum px-3 py-1.5 text-sm">{running.map((e) => <option key={e.id} value={e.id}>{e.ref} ({e.measurement.slice(0, 8)})</option>)}</select></Field>
        <Field label="Input (sent to stdin, never stored)" htmlFor="inf-in"><textarea id="inf-in" rows={2} value={input} onChange={(e) => setInput(e.target.value)} className="rounded-lg border border-border-plum px-3 py-1.5 text-sm font-mono" /></Field>
        <div><Button type="submit" variant="secondary" reason={!allowCmd ? "Repo commands are disabled on this host" : !eid ? "Start an enclave first" : undefined}>Run inference</Button></div>
      </form>
      {output !== null && <div className="mt-3 text-xs"><p className="font-semibold mb-1">One-time output (not persisted):</p><pre className="bg-lav p-2 rounded overflow-x-auto">{output}</pre></div>}
    </Card>
  );
}

export function RuntimeTab({ projectId }: { projectId: string }) {
  const [passports, setPassports] = useState<Array<{ id: string; commit_sha: string; status: string }>>([]);
  const [enclaves, setEnclaves] = useState<EnclaveItem[]>([]), [receipts, setReceipts] = useState<ReceiptItem[]>([]);
  const [pubKey, setPubKey] = useState(""), [allowCmd, setAllowCmd] = useState(false), [enclaveId, setEnclaveId] = useState(""), [reports, setReports] = useState<Record<string, VerifyReport>>({});

  const reload = async () => {
    const [p, r] = await Promise.all([apiJson<{ passports: Array<{ id: string; commit_sha: string; status: string }> }>(`/api/projects/${projectId}/passports`), apiJson<{ platformPubKey: string; allowRepoCommands: boolean; enclaves: EnclaveItem[]; receipts: ReceiptItem[] }>(`/api/runtime/enclaves?projectId=${projectId}`)]);
    if (p) setPassports(p.passports.filter((x) => x.status === "APPROVED"));
    if (r) { setPubKey(r.platformPubKey); setAllowCmd(r.allowRepoCommands); setEnclaves(r.enclaves); setReceipts(r.receipts); }
  };
  useEffect(() => {
    void Promise.all([apiJson<{ passports: Array<{ id: string; commit_sha: string; status: string }> }>(`/api/projects/${projectId}/passports`), apiJson<{ platformPubKey: string; allowRepoCommands: boolean; enclaves: EnclaveItem[]; receipts: ReceiptItem[] }>(`/api/runtime/enclaves?projectId=${projectId}`)]).then(([p, r]) => {
      if (p) setPassports(p.passports.filter((x) => x.status === "APPROVED"));
      if (r) { setPubKey(r.platformPubKey); setAllowCmd(r.allowRepoCommands); setEnclaves(r.enclaves); setReceipts(r.receipts); }
    });
  }, [projectId]);

  return (
    <div className="flex flex-col gap-4">
      <div className="bg-lav border border-purple rounded-[12px] p-4 text-xs flex flex-col gap-1.5"><div className="flex items-center gap-2"><Badge status="PARTIAL" label="SIMULATED · Tier 0" /><strong>Software TEE simulator. The platform key lives on this host, so this demonstrates the protocol, not hardware isolation.</strong></div>{pubKey && <div className="flex items-center gap-2"><span>Pinned platform root:</span><ShaChip sha={pubKey} length={16} /></div>}</div>
      <StartEnclaveCard passports={passports} enclaves={enclaves} onStarted={(id) => { setEnclaveId(id); void reload(); }} />
      <InferCard enclaves={enclaves} allowCmd={allowCmd} selectedId={enclaveId} onChangeId={setEnclaveId} onDone={() => void reload()} />
      <Card title="Signed receipts (SIMULATED · Tier 0)"><div className="flex flex-col gap-3">{receipts.map((r) => (
        <div key={r.id} className="border border-border-plum rounded-lg p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><TimeAgo iso={new Date(r.signed_at * 1000).toISOString()} /><span>Output:</span><ShaChip sha={r.output_hash} />{r.last_result && <Badge status={r.last_result} />}</div><div className="flex gap-2"><Button variant="secondary" onClick={async () => { const res = await apiJson<{ report: VerifyReport }>(`/api/receipts/${r.id}/verify`, { method: "POST" }); if (res) { setReports((p) => ({ ...p, [r.id]: res.report })); void reload(); } }}>Verify</Button><Button variant="ghost" onClick={() => downloadFile(`receipt-${r.id}.json`, JSON.stringify({ payload: r.payload, signature: r.signature }, null, 2))}>Export receipt JSON</Button></div></div>
          {reports[r.id] && <VerifyPanel report={reports[r.id]} />}
        </div>
      ))}</div></Card>
    </div>
  );
}
