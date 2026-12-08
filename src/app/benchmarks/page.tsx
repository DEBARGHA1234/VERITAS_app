import { BenchmarksView, type BenchmarkScan } from "@/components/BenchmarksView";
import { getDb } from "@/lib/db";
import { summarize } from "@/lib/timing";

export const dynamic = "force-dynamic";

export default function BenchmarksPage() {
  const db = getDb();
  const scans = db.prepare("SELECT s.id, s.project_id, p.repo, s.base_sha, s.head_sha, s.options, s.status, s.started_at FROM scans s JOIN projects p ON p.id = s.project_id ORDER BY s.started_at DESC").all() as Array<Record<string, unknown>>;
  const runs = db.prepare("SELECT scan_id, engine, total_ms FROM scan_runs").all() as Array<{ scan_id: string; engine: string; total_ms: number }>;
  const results = db.prepare("SELECT scan_id, engine, result FROM scan_results").all() as Array<{ scan_id: string; engine: string; result: string }>;
  const items = scans.map((s) => {
    const myRuns = runs.filter((r) => r.scan_id === s.id);
    const myRes = Object.fromEntries(results.filter((r) => r.scan_id === s.id).map((r) => [r.engine, JSON.parse(r.result)]));
    const summaries = Object.fromEntries([...new Set(myRuns.map((r) => r.engine))].map((e) => [e, summarize(myRuns.filter((r) => r.engine === e).map((r) => r.total_ms))]));
    return { ...s, options: JSON.parse(String(s.options)), summaries, results: myRes };
  }) as BenchmarkScan[];
  return <BenchmarksView initial={items} />;
}

