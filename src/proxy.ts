import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySessionCookie } from "./lib/auth";
import { getEnv } from "./lib/env";

const PUBLIC = new Set(["/login", "/api/auth/login", "/api/health", "/icon.svg", "/favicon.ico"]);
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function sameOrigin(req: NextRequest): boolean {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const origin = req.headers.get("origin");
  const sfs = req.headers.get("sec-fetch-site");
  if (sfs && sfs !== "same-origin" && sfs !== "none") return false;
  if (!origin || !host) return true;
  try { return new URL(origin).host === host; } catch { return false; }
}

function nextWithCsp(req: NextRequest): NextResponse {
  const nonce = Buffer.from(randomUUID()).toString("base64");
  const evalSrc = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  const csp = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${evalSrc}; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;
  const reqHeaders = new Headers(req.headers);
  reqHeaders.set("x-nonce", nonce);
  reqHeaders.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers: reqHeaders } });
  res.headers.set("Content-Security-Policy", csp);
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "same-origin");
  if (req.headers.get("x-forwarded-proto") === "https" || req.nextUrl.protocol === "https:") res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  return res;
}

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (MUTATING.has(req.method) && !sameOrigin(req)) return NextResponse.json({ error: "Cross-origin request rejected" }, { status: 403 });
  const authed = getEnv().authBypass || verifySessionCookie(req.cookies.get(SESSION_COOKIE)?.value);
  if (!PUBLIC.has(pathname) && !authed) {
    return pathname.startsWith("/api/") ? NextResponse.json({ error: "Unauthorized" }, { status: 401 }) : NextResponse.redirect(new URL("/login", req.url));
  }
  return nextWithCsp(req);
}
export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
