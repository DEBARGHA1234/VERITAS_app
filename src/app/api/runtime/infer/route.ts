import { z } from "zod";
import { runInference } from "@/lib/enclave";
import { route } from "@/lib/route";

const Body = z.object({ enclaveId: z.string().min(1), input: z.string(), nonce: z.string().optional() });

export const POST = route(async (_req, { body }) => runInference(body.enclaveId, body.input, body.nonce), Body);
