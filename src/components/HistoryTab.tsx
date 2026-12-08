"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ShaChip } from "@/components/ui/ShaChip";
import { Table, type Column } from "@/components/ui/Table";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { apiJson } from "@/lib/client";

type ScanRow = {
  id: string; base_sha: string; head_sha: string; status: string;
  setup_ms: number | null; started_at: string; options: { engines: string[]; repeats: number };
};

export function HistoryTab({ projectId }: { projectId: string }) {
  const [scans, setScans] = useState<ScanRow[]>([]);
  useEffect(() => {
    void apiJson<{ scans: ScanRow[] }>(`/api/projects/${projectId}/scans`).then((d) => { if (d) setScans(d.scans); });
  }, [projectId]);

  if (scans.length === 0) return <EmptyState title="No scans yet for this project." />;
  const cols: Column<ScanRow>[] = [
    { key: "date", label: "Started", sortValue: (s) => s.started_at, render: (s) => <TimeAgo iso={s.started_at} /> },
    { key: "refs", label: "Base → Head", render: (s) => <span className="inline-flex items-center gap-1"><ShaChip sha={s.base_sha} length={6} />→<ShaChip sha={s.head_sha} length={6} /></span> },
    { key: "eng", label: "Engines", render: (s) => s.options.engines.join(", ") },
    { key: "rep", label: "Repeats", render: (s) => s.options.repeats },
    { key: "st", label: "Status", render: (s) => <Badge status={s.status === "completed" ? "PASS" : s.status === "failed" ? "FAIL" : "PARTIAL"} label={s.status} /> },
    { key: "open", label: "", render: (s) => <Link href={`/projects/${projectId}/scans/${s.id}`} className="text-purple hover:underline font-medium">View report</Link> },
  ];
  return <Card title="Scan history"><Table rows={scans} columns={cols} rowKey={(s) => s.id} /></Card>;
}

