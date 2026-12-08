import { z } from "zod";
import { getDb } from "@/lib/db";
import { getPlatformPubKey, isEnclaveRunning, startEnclave } from "@/lib/enclave";
import { getEnv } from "@/lib/env";
import { route } from "@/lib/route";

const Body = z.object({ passportId: z.string().min(1), ref: z.string().optional() });

export const GET = route(async (req) => {
  const pid = req.nextUrl.searchParams.get("projectId") ?? "";
  const db = getDb();
  const enclaves = db.prepare("SELECT e.* FROM enclaves e JOIN passports p ON p.id = e.passport_id WHERE p.project_id = ? ORDER BY e.started_at DESC").all(pid) as Array<{ id: string; quote: string } & Record<string, unknown>>;
  const receipts = db.prepare("SELECT r.* FROM receipts r JOIN enclaves e ON e.id = r.enclave_id JOIN passports p ON p.id = e.passport_id WHERE p.project_id = ? ORDER BY r.signed_at DESC").all(pid) as Array<{ receipt: string } & Record<string, unknown>>;
  return {
    mode: "SIMULATED · Tier 0", platformPubKey: getPlatformPubKey(), allowRepoCommands: getEnv().allowRepoCommands,
    enclaves: enclaves.map((e) => ({ ...e, quote: JSON.parse(e.quote).payload, running: isEnclaveRunning(e.id) })),
    receipts: receipts.map((r) => ({ ...r, payload: JSON.parse(r.receipt) })),
  };
});

export const POST = route(async (_req, { body }) => ({ enclave: await startEnclave(body.passportId, body.ref) }), Body);
