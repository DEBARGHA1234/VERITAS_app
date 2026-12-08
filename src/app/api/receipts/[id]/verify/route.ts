import { route } from "@/lib/route";
import { verifyReceipt } from "@/lib/verify";

export const POST = route(async (_req, { params }) => ({ report: verifyReceipt((await params).id) }));
