import { z } from "zod";
import { getConnector, listConnectionStatuses } from "@/lib/connectors";
import { getDb } from "@/lib/db";
import { route } from "@/lib/route";
import { encryptSecret } from "@/lib/secrets";

const Body = z.object({ id: z.string().min(1), credentials: z.record(z.string(), z.string()) });

export const GET = route(async () => ({ connections: listConnectionStatuses() }));

export const POST = route(async (_req, { body }) => {
  const conn = getConnector(body.id);
  const res = await conn.test(body.credentials);
  const enc = encryptSecret(JSON.stringify(body.credentials));
  const now = new Date().toISOString();
  getDb().prepare("INSERT INTO connections (id, secret_enc, meta, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET secret_enc = excluded.secret_enc, meta = excluded.meta, created_at = excluded.created_at")
    .run(conn.id, enc, JSON.stringify(res.meta), now);
  return { id: conn.id, identity: res.identity, meta: res.meta };
}, Body);
