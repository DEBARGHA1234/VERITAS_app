"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ShaChip } from "@/components/ui/ShaChip";
import { Stat } from "@/components/ui/Stat";
import { Table, type Column } from "@/components/ui/Table";
import { apiJson, downloadFile } from "@/lib/client";
import type { LineByLineResult } from "@/lib/engines/lineByLine";
import type { ShadowResult } from "@/lib/engines/shadow";
import type { TimingSummary } from "@/lib/timing";
import { ShadowDetail } from "./ShadowDetail";

export type ScanDetailView = {
  id: string; repo: string; base_sha: string; head_sha: string; status: string; phase: string | null;
  error: string | null; setup_ms: number | null; options: { repeats: number; shadow: { delta: number } };
  runs: Array<{ engine: string; run_index: number; total_ms: number; phases: Record<string, number>; cold: boolean }>;
  summaries: Record<string, TimingSummary>;
  results: { lineByLine?: LineByLineResult; shadow?: ShadowResult };
};

function TimingTable({ summaries }: { summaries: Record<string, TimingSummary> }) {
  const rows = Object.entries(summaries).map(([engine, s]) => ({ engine, ...s }));
  const cols: Column<typeof rows[number]>[] = [
    { key: "e", label: "Engine", render: (r) => r.engine },
    { key: "min", label: "Min ms", render: (r) => r.min.toFixed(1) },
    { key: "med", label: "Median ms", render: (r) => r.median.toFixed(1) },
    { key: "p95", label: "p95 ms", render: (r) => (r.p95 === null ? "—" : r.p95.toFixed(1)) },
    { key: "max", label: "Max ms", render: (r) => r.max.toFixed(1) },
    { key: "cold", label: "Cold ms", render: (r) => r.cold.toFixed(1) },
    { key: "warm", label: "Warm median", render: (r) => (r.warmMedian === null ? "—" : r.warmMedian.toFixed(1)) },
  ];
  return <Table rows={rows} columns={cols} rowKey={(r) => r.engine} />;
}

function LineByLineCard({ lbl }: { lbl: LineByLineResult }) {
  const cols: Column<LineByLineResult["files"][number]>[] = [
    { key: "p", label: "File", sortValue: (f) => f.path, render: (f) => <span className="font-mono text-xs">{f.path}</span> },
    { key: "s", label: "Slot", render: (f) => f.slot ?? "unclassified" },
    { key: "a", label: "Added", sortValue: (f) => f.added, render: (f) => f.added },
    { key: "r", label: "Removed", sortValue: (f) => f.removed, render: (f) => f.removed },
  ];
  return (
    <Card title={`Line-by-line detail (${lbl.totalPlaces} changed lines)`}>
      <Table rows={lbl.files} columns={cols} rowKey={(f) => f.path} />
      {lbl.syntaxErrors.length > 0 && <ul className="mt-4 text-xs flex flex-col gap-1">{lbl.syntaxErrors.map((e) => <li key={e.file} className="bg-lav border-l-2 border-pink px-2 py-1">{e.file}: {e.message}</li>)}</ul>}
    </Card>
  );
}

function ScanStats({ scan, lbl }: { scan: ScanDetailView; lbl?: LineByLineResult }) {
  const added = lbl?.files.reduce((a, f) => a + f.added, 0) ?? 0;
  const removed = lbl?.files.reduce((a, f) => a + f.removed, 0) ?? 0;
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <Stat label="Base → Head" value={`${scan.base_sha.slice(0, 7)} → ${scan.head_sha.slice(0, 7)}`} />
      <Stat label="Setup time" value={scan.setup_ms !== null ? `${scan.setup_ms.toFixed(1)} ms` : "—"} />
      <Stat label="Files changed" value={lbl?.files.length ?? "—"} />
      <Stat label="Lines (+/-)" value={lbl ? `+${added} / -${removed}` : "—"} />
    </div>
  );
}

export function ScanResults({ scan, canWriteIssues }: { scan: ScanDetailView; canWriteIssues: boolean }) {
  const [issueUrl, setIssueUrl] = useState("");
  async function createIssue() {
    const data = await apiJson<{ issue: { url: string; number: number } }>(`/api/scans/${scan.id}/issue`, { method: "POST" });
    if (data) { setIssueUrl(data.issue.url); toast.success(`Opened GitHub issue #${data.issue.number}`); }
  }
  return (
    <div className="flex flex-col gap-4">
      <ScanStats scan={scan} lbl={scan.results.lineByLine} />
      <div className="flex flex-wrap items-center gap-2 no-print">
        <ShaChip sha={scan.base_sha} href={`https://github.com/${scan.repo}/commit/${scan.base_sha}`} />
        <ShaChip sha={scan.head_sha} href={`https://github.com/${scan.repo}/commit/${scan.head_sha}`} />
        <Button variant="secondary" onClick={() => downloadFile(`scan-${scan.id}.json`, JSON.stringify(scan, null, 2))}>Export JSON</Button>
        <Button variant="ghost" reason={canWriteIssues ? undefined : "Connect GitHub with Issues: write permission"} onClick={() => void createIssue()}>Create GitHub issue</Button>
        <Button variant="ghost" onClick={() => window.print()}>Print / Save PDF</Button>
        {issueUrl && <a href={issueUrl} target="_blank" rel="noreferrer" className="text-sm text-purple hover:underline">View issue</a>}
      </div>
      <Card title="Engine timing comparison"><TimingTable summaries={scan.summaries} /><p className="text-xs text-muted-plum mt-3">Machine time only. Shadow run executes the probe command twice per repeat.</p></Card>
      <Card title="Phase breakdown (per run)"><ul className="text-xs font-mono flex flex-col gap-1">{scan.runs.map((r) => <li key={`${r.engine}-${r.run_index}`}>{r.engine} #{r.run_index + 1}{r.cold ? " (cold)" : ""}: {r.total_ms.toFixed(1)} ms — {JSON.stringify(r.phases)}</li>)}</ul></Card>
      {scan.results.lineByLine && <LineByLineCard lbl={scan.results.lineByLine} />}
      {scan.results.shadow && <ShadowDetail shadow={scan.results.shadow} delta={scan.options.shadow.delta} />}
    </div>
  );
}
