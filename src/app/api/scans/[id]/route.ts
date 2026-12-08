import { getDb } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { route } from "@/lib/route";
import { getScanDetail } from "@/lib/scan";

export const GET = route(async (_req, { params }) => {
  const scan = getScanDetail((await params).id);
  if (!scan) throw new HttpError(404, "Scan not found");
  return { scan };
});

export const DELETE = route(async (_req, { params }) => {
  const res = getDb().prepare("DELETE FROM scans WHERE id = ?").run((await params).id);
  if (res.changes === 0) throw new HttpError(404, "Scan not found");
  return { ok: true };
});
