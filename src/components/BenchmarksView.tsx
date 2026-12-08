"use client";
import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ShaChip } from "@/components/ui/ShaChip";
import { Stat } from "@/components/ui/Stat";
import { Table, type Column } from "@/components/ui/Table";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { apiJson, downloadFile } from "@/lib/client";
import type { TimingSummary } from "@/lib/timing";

export type BenchmarkScan = {
  id: string; project_id: string; repo: string; base_sha: string; head_sha: string;
  status: string; started_at: string; options: { repeats: number };
  summaries: Record<string, TimingSummary>;
  results: { lineByLine?: { totalPlaces: number; declaredClaims: string[] }; shadow?: { claims: Array<{ decision: string }> } };
};

type FlatRow = {
  key: string; scanId: string; projectId: string; startedAt: string; repo: string;
  baseSha: string; headSha: string; engine: string; repeats: number;
  median: number; min: number; max: number; flagged: number; claimsToReaudit: number;
};

function rowCounts(s: BenchmarkScan, engine: string) {
  if (engine === "lineByLine") return { flagged: s.results.lineByLine?.totalPlaces ?? 0, claims: s.results.lineByLine?.declaredClaims.length ?? 0 };
  const n = s.results.shadow?.claims.filter((c) => c.decision === "REAUDIT").length ?? 0;
  return { flagged: n, claims: n };
}

function flattenRows(scans: BenchmarkScan[]): FlatRow[] {
  return scans.flatMap((s) => Object.entries(s.summaries).map(([engine, sum]) => {
    const c = rowCounts(s, engine);
    return {
      key: `${s.id}:${engine}`, scanId: s.id, projectId: s.project_id, startedAt: s.started_at,
      repo: s.repo, baseSha: s.base_sha, headSha: s.head_sha, engine, repeats: s.options.repeats,
      median: sum.median, min: sum.min, max: sum.max, flagged: c.flagged, claimsToReaudit: c.claims,
    };
  }));
}

function medianSpeedup(scans: BenchmarkScan[]): string {
  const ratios = scans.filter((s) => s.status === "completed" && s.summaries.lineByLine && s.summaries.shadow && s.summaries.shadow.median > 0)
    .map((s) => s.summaries.lineByLine.median / s.summaries.shadow.median).sort((a, b) => a - b);
  if (ratios.length === 0) return "—";
  const m = Math.floor(ratios.length / 2);
  return `${(ratios.length % 2 === 1 ? ratios[m] : (ratios[m - 1] + ratios[m]) / 2).toFixed(2)}x`;
}

function benchmarkCols(onDelete: (id: string) => void): Column<FlatRow>[] {
  return [
    { key: "date", label: "Date", sortValue: (r) => r.startedAt, render: (r) => <Link href={`/projects/${r.projectId}/scans/${r.scanId}`} className="text-purple hover:underline"><TimeAgo iso={r.startedAt} /></Link> },
    { key: "repo", label: "Repository", sortValue: (r) => r.repo, render: (r) => r.repo },
    { key: "ref", label: "Base → Head", render: (r) => <span className="inline-flex items-center gap-1"><ShaChip sha={r.baseSha} length={6} />→<ShaChip sha={r.headSha} length={6} /></span> },
    { key: "eng", label: "Engine", sortValue: (r) => r.engine, render: (r) => r.engine },
    { key: "rep", label: "Repeats", sortValue: (r) => r.repeats, render: (r) => r.repeats },
    { key: "med", label: "Median ms", sortValue: (r) => r.median, render: (r) => r.median.toFixed(1) },
    { key: "mm", label: "Min–Max ms", render: (r) => `${r.min.toFixed(1)}–${r.max.toFixed(1)}` },
    { key: "flg", label: "Flagged", sortValue: (r) => r.flagged, render: (r) => r.flagged },
    { key: "clm", label: "Claims to re-audit", sortValue: (r) => r.claimsToReaudit, render: (r) => r.claimsToReaudit },
    { key: "del", label: "", render: (r) => <Button variant="ghost" onClick={() => onDelete(r.scanId)}>Delete</Button> },
  ];
}

function SpeedChart({ scans }: { scans: BenchmarkScan[] }) {
  const data = scans.filter((s) => s.status === "completed").slice(0, 12).map((s) => ({
    name: `${s.repo.split("/")[1] ?? s.repo} (${s.head_sha.slice(0, 6)})`,
    lineByLine: s.summaries.lineByLine ? Number(s.summaries.lineByLine.median.toFixed(1)) : undefined,
    shadow: s.summaries.shadow ? Number(s.summaries.shadow.median.toFixed(1)) : undefined,
  }));
  if (data.length === 0) return null;
  return (
    <Card title="Median total ms per engine">
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data}>
            <CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis /><Tooltip /><Legend />
            <Bar dataKey="lineByLine" name="Line-by-line" fill="var(--purple)"><LabelList dataKey="lineByLine" position="top" /></Bar>
            <Bar dataKey="shadow" name="Shadow (DIR)" fill="var(--pink)"><LabelList dataKey="shadow" position="top" /></Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

export function BenchmarksView({ initial }: { initial: BenchmarkScan[] }) {
  const [scans, setScans] = useState(initial);
  const [toDelete, setToDelete] = useState<string | null>(null);
  if (scans.length === 0) return <EmptyState title="No scans yet. Run a scan from a project." />;
  const rows = flattenRows(scans);
  const csv = ["date,repo,base,head,engine,repeats,median_ms,min_ms,max_ms,flagged,claims_to_reaudit",
    ...rows.map((r) => [r.startedAt, r.repo, r.baseSha, r.headSha, r.engine, r.repeats, r.median.toFixed(2), r.min.toFixed(2), r.max.toFixed(2), r.flagged, r.claimsToReaudit].join(","))].join("\n");

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3"><h1 className="text-xl font-bold text-plum">Benchmarks</h1><Button variant="primary" onClick={() => downloadFile("veritas-benchmarks.csv", csv, "text/csv")}>Export CSV</Button></div>
      <div className="grid gap-3 sm:grid-cols-2"><Stat label="Median speed-up (line-by-line ÷ shadow)" value={medianSpeedup(scans)} hint="above 1 means the shadow run was faster" /><Stat label="Stored scan runs" value={rows.length} /></div>
      <SpeedChart scans={scans} />
      <Card><Table rows={rows} columns={benchmarkCols(setToDelete)} rowKey={(r) => r.key} filterText={(r) => r.repo} /><p className="text-xs text-muted-plum mt-3">Machine time only. Human review time is not measured.</p></Card>
      <ConfirmDialog open={Boolean(toDelete)} onOpenChange={(o) => !o && setToDelete(null)} title="Delete scan run?" description="This permanently removes the scan and its timing rows." confirmLabel="Delete run" onConfirm={async () => { if (toDelete && await apiJson(`/api/scans/${toDelete}`, { method: "DELETE" })) { setScans((p) => p.filter((s) => s.id !== toDelete)); setToDelete(null); toast.success("Scan deleted"); } }} />
    </div>
  );
}
