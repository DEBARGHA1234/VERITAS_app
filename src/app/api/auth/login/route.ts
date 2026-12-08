import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkThrottle, clearAuthThrottle, recordAuthFailure, SESSION_COOKIE, signSessionCookie, verifyPassword } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { log } from "@/lib/log";

const Body = z.object({ password: z.string().min(1) });

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const gate = checkThrottle(ip);
  if (!gate.allowed) return NextResponse.json({ error: `Too many failures. Retry in ${gate.retryAfterSec}s` }, { status: 429 });
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Password is required" }, { status: 400 });
  const env = getEnv();
  if (!env.adminPasswordHash || !verifyPassword(parsed.data.password, env.adminPasswordHash)) {
    recordAuthFailure(ip);
    log("warn", "login_failed", { ip });
    return NextResponse.json({ error: "Invalid password" }, { status: 401 });
  }
  clearAuthThrottle(ip);
  log("info", "login_ok", { ip });
  const res = NextResponse.json({ ok: true });
  const https = req.headers.get("x-forwarded-proto") === "https" || req.nextUrl.protocol === "https:";
  res.cookies.set(SESSION_COOKIE, signSessionCookie(), { httpOnly: true, sameSite: "strict", secure: https, path: "/", maxAge: 12 * 3600 });
  return res;
}
