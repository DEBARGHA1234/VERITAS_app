import { z } from "zod";
import { createCandidate, listPassports } from "@/lib/passports";
import { route } from "@/lib/route";

const Body = z.object({ ref: z.string().min(1) });

export const GET = route(async (_req, { params }) => listPassports((await params).id));

export const POST = route(async (_req, { params, body }) => ({ passport: await createCandidate((await params).id, body.ref) }), Body);
