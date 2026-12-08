import { getDb } from "../db";
import { HttpError } from "../http";
import { githubConnector } from "./github";
import { vercelConnector } from "./vercel";

const CONNECTORS = [githubConnector, vercelConnector] as const;

export function getConnector(id: string) {
  const c = CONNECTORS.find((item) => item.id === id);
  if (!c) throw new HttpError(404, `Unknown connector: ${id}`);
  return c;
}

export function listConnectionStatuses() {
  const rows = getDb().prepare("SELECT id, meta, created_at FROM connections").all() as Array<{ id: string; meta: string; created_at: string }>;
  const map = new Map(rows.map((r) => [r.id, r]));
  return CONNECTORS.map((c) => {
    const row = map.get(c.id);
    return { id: c.id, label: c.label, helpText: c.helpText, fields: c.fields, connected: Boolean(row), meta: row ? (JSON.parse(row.meta) as Record<string, unknown>) : null, createdAt: row?.created_at ?? null };
  });
}
