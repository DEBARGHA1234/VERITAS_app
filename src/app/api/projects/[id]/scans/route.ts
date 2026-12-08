import { getDb } from "@/lib/db";
import { route } from "@/lib/route";
import { ScanOptionsSchema, startScan } from "@/lib/scan";

export const GET = route(async (_req, { params }) => {
  const { id } = await params;
  const scans = getDb().prepare("SELECT id, base_sha, head_sha, options, status, phase, error, setup_ms, started_at, finished_at FROM scans WHERE project_id = ? ORDER BY started_at DESC").all(id) as Array<Record<string, unknown>>;
  return { scans: scans.map((s) => ({ ...s, options: JSON.parse(String(s.options)) })) };
});

export const POST = route(async (_req, { params, body }) => ({
  scanId: await startScan((await params).id, body),
}), ScanOptionsSchema);
