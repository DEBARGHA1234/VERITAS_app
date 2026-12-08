import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";
import { getEnv } from "./env";

export const SESSION_COOKIE = "veritas_session";
const TTL_SEC = 12 * 3600;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 5;

const g = globalThis as { __veritasThrottle?: Map<string, number[]> };
const fails = (g.__veritasThrottle ??= new Map<string, number[]>());

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const expected = Buffer.from(parts[2], "hex");
  const actual = scryptSync(password, parts[1], 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function hmacSign(payloadB64: string): string {
  return createHmac("sha256", getEnv().sessionSecret).update(payloadB64).digest("base64url");
}

export function signSessionCookie(nowSec = Math.floor(Date.now() / 1000)): string {
  const payload = Buffer.from(JSON.stringify({ exp: nowSec + TTL_SEC })).toString("base64url");
  return `${payload}.${hmacSign(payload)}`;
}

export function verifySessionCookie(token: string | undefined, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (!token) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const sig = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(hmacSign(payload));
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { exp?: number };
    return typeof data.exp === "number" && data.exp > nowSec;
  } catch {
    return false;
  }
}

export function checkThrottle(ip: string, nowMs = Date.now()): { allowed: boolean; retryAfterSec: number } {
  const recent = (fails.get(ip) ?? []).filter((t) => nowMs - t < WINDOW_MS);
  if (recent.length === 0) fails.delete(ip);
  else fails.set(ip, recent);
  if (recent.length < MAX_FAILS) return { allowed: true, retryAfterSec: 0 };
  return { allowed: false, retryAfterSec: Math.ceil((recent[0] + WINDOW_MS - nowMs) / 1000) };
}

export function recordAuthFailure(ip: string, nowMs = Date.now()): void {
  const recent = (fails.get(ip) ?? []).filter((t) => nowMs - t < WINDOW_MS);
  recent.push(nowMs);
  fails.set(ip, recent);
}

export function clearAuthThrottle(ip: string): void {
  fails.delete(ip);
}
