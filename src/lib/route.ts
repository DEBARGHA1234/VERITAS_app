import { NextRequest, NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { HttpError } from "./http";
import { log } from "./log";

export function route<T = unknown>(
  handler: (req: NextRequest, ctx: { params: Promise<Record<string, string>>; body: T }) => Promise<unknown>,
  schema?: ZodType<T>,
) {
  return async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
    try {
      const body = schema ? schema.parse(await req.json().catch(() => ({}))) : (undefined as T);
      const data = await handler(req, { params: ctx.params, body });
      return NextResponse.json(data);
    } catch (err) {
      if (err instanceof ZodError) {
        return NextResponse.json({ error: err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") }, { status: 400 });
      }
      if (err instanceof HttpError) return NextResponse.json({ error: err.message }, { status: err.status });
      const msg = err instanceof Error ? err.message : "Internal error";
      log("error", "api_error", { path: req.nextUrl.pathname, message: msg });
      return NextResponse.json({ error: msg }, { status: 500 });
    }
  };
}
