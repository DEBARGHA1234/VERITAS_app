"use client";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { ShaChip } from "@/components/ui/ShaChip";
import { apiJson } from "@/lib/client";
import { ScanResults, type ScanDetailView } from "./ScanResults";

type TrustState = { allowRepoCommands: boolean; command: string[] | null; sha: string; cmdHash: string | null; trusted: boolean };

function TrustBanner({ projectId, trust, onTrusted }: { projectId: string; trust: TrustState; onTrusted: () => void }) {
  if (!trust.command) return null;
  if (!trust.allowRepoCommands) return <p className="text-xs bg-lav border-l-2 border-purple px-3 py-2">Repo commands are disabled on this host.</p>;
  if (trust.trusted) return null;
  return (
    <div className="bg-lav border border-purple rounded-lg p-3 flex flex-col gap-2 text-xs">
      <p className="font-semibold">Trust gate required for probe command:</p>
      <code className="bg-white px-2 py-1 rounded border border-border-plum">{trust.command.join(" ")}</code>
      <div className="flex items-center gap-2"><span>Commit:</span><ShaChip sha={trust.sha} /></div>
      <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
        <input type="checkbox" onChange={async (e) => { if (e.target.checked && trust.cmdHash && await apiJson(`/api/projects/${projectId}/trust`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cmdHash: trust.cmdHash }) })) { toast.success("Probe command trusted"); onTrusted(); } }} />
        <span>I trust this repository</span>
      </label>
    </div>
  );
}

function ScanForm({ projectId, branches, initialBase, initialHead, onStarted }: {
  projectId: string; branches: string[]; initialBase?: string; initialHead?: string; onStarted: (s: ScanDetailView) => void;
}) {
  const [baseRef, setBaseRef] = useState(initialBase || ""), [headRef, setHeadRef] = useState(initialHead || "");
  const [useLbl, setUseLbl] = useState(true), [useShadow, setUseShadow] = useState(true), [repeats, setRepeats] = useState(3);
  const [mode, setMode] = useState<"A" | "B">("A"), [epsilon, setEpsilon] = useState(0.01), [delta, setDelta] = useState(0.05);
  const [trust, setTrust] = useState<TrustState | null>(null);

  useEffect(() => {
    let active = true;
    void apiJson<TrustState>(`/api/projects/${projectId}/trust?ref=${encodeURIComponent(headRef)}`).then((d) => { if (active && d) setTrust(d); });
    return () => { active = false; };
  }, [projectId, headRef]);

  async function onRun(e: FormEvent) {
    e.preventDefault();
    const engines = [...(useLbl ? ["lineByLine"] : []), ...(useShadow ? ["shadow"] : [])];
    const d = await apiJson<{ scanId: string }>(`/api/projects/${projectId}/scans`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ baseRef, headRef, engines, repeats, shadow: { mode, epsilon, delta } }) });
    const det = d ? await apiJson<{ scan: ScanDetailView }>(`/api/scans/${d.scanId}`) : null;
    if (det) onStarted(det.scan);
  }

  return (
    <Card title="Run differential scan"><form onSubmit={onRun} className="flex flex-col gap-4">
      <datalist id="veritas-branches">{branches.map((b) => <option key={b} value={b} />)}</datalist>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Base ref" htmlFor="base-ref"><input id="base-ref" list="veritas-branches" required value={baseRef} onChange={(e) => setBaseRef(e.target.value)} className="rounded-lg border border-border-plum px-3 py-1.5 text-sm" /></Field>
        <Field label="Head ref" htmlFor="head-ref"><input id="head-ref" list="veritas-branches" required value={headRef} onChange={(e) => setHeadRef(e.target.value)} className="rounded-lg border border-border-plum px-3 py-1.5 text-sm" /></Field>
        <Field label="Repeats (1–10)" htmlFor="repeats" hint="Shadow run executes the probe command 2 x repeats times"><input id="repeats" type="number" min={1} max={10} value={repeats} onChange={(e) => setRepeats(Number(e.target.value))} className="rounded-lg border border-border-plum px-3 py-1.5 text-sm" /></Field>
      </div>
      <div className="flex flex-wrap gap-4 text-sm items-center">
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={useLbl} onChange={(e) => setUseLbl(e.target.checked)} />Line-by-line</label>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={useShadow} onChange={(e) => setUseShadow(e.target.checked)} />Shadow (DIR)</label>
        <label className="inline-flex items-center gap-1.5">Mode:<select value={mode} onChange={(e) => setMode(e.target.value as "A" | "B")} className="rounded border border-border-plum px-2 py-1 text-xs"><option value="A">A (strict)</option><option value="B">B (statistical inheritance)</option></select></label>
        <label className="inline-flex items-center gap-1.5">ε:<input type="number" step="0.001" value={epsilon} onChange={(e) => setEpsilon(Number(e.target.value))} className="w-20 rounded border border-border-plum px-2 py-1 text-xs" /></label>
        <label className="inline-flex items-center gap-1.5">δ:<input type="number" step="0.01" value={delta} onChange={(e) => setDelta(Number(e.target.value))} className="w-20 rounded border border-border-plum px-2 py-1 text-xs" /></label>
      </div>
      {trust && <TrustBanner projectId={projectId} trust={trust} onTrusted={() => setTrust({ ...trust, trusted: true })} />}
      <div><Button type="submit" variant="primary" disabled={!useLbl && !useShadow}>Run scan</Button></div>
    </form></Card>
  );
}

function ScanStatus({ scan, canWriteIssues }: { scan: ScanDetailView | null; canWriteIssues: boolean }) {
  if (!scan) return null;
  if (scan.status === "running") return <Card title="Scan in progress"><Badge status="PARTIAL" label={`Running: ${scan.phase ?? "initializing"}`} /></Card>;
  if (scan.status === "failed") return <Card title="Scan failed"><Badge status="FAIL" label={scan.error ?? "Failed"} /></Card>;
  return <ScanResults scan={scan} canWriteIssues={canWriteIssues} />;
}

export function ScanTab({ projectId, branches, defaultBranch, canWriteIssues, initialBase, initialHead }: {
  projectId: string; branches: string[]; defaultBranch: string; canWriteIssues: boolean; initialBase?: string; initialHead?: string;
}) {
  const [scan, setScan] = useState<ScanDetailView | null>(null);
  useEffect(() => {
    if (!scan || scan.status !== "running") return;
    const iv = setInterval(() => { void apiJson<{ scan: ScanDetailView }>(`/api/scans/${scan.id}`).then((d) => d && setScan(d.scan)); }, 1000);
    return () => clearInterval(iv);
  }, [scan]);

  return (
    <div className="flex flex-col gap-5">
      <ScanForm projectId={projectId} branches={branches} initialBase={initialBase || `${defaultBranch}~1`} initialHead={initialHead || defaultBranch} onStarted={setScan} />
      <ScanStatus scan={scan} canWriteIssues={canWriteIssues} />
    </div>
  );
}
