import { getDb } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { route } from "@/lib/route";

export const DELETE = route(async (_req, { params }) => {
  const { id } = await params;
  const res = getDb().prepare("DELETE FROM connections WHERE id = ?").run(id);
  if (res.changes === 0) throw new HttpError(404, "Connection not found");
  return { ok: true };
});
