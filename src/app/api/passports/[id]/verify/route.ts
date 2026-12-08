import { verifyPassport } from "@/lib/passports";
import { route } from "@/lib/route";

export const POST = route(async (_req, { params }) => ({ verification: await verifyPassport((await params).id) }));
