import { randomBytes, scryptSync } from "node:crypto";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { checkThrottle, clearAuthThrottle, recordAuthFailure, SESSION_COOKIE, signSessionCookie, verifyPassword, verifySessionCookie } from "@/lib/auth";
import { parseEnv } from "@/lib/env";
import { proxy } from "@/proxy";

function makeHash(pw: string): string {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$${salt}$${scryptSync(pw, salt, 64).toString("hex")}`;
}

describe("env validation", () => {
  it("fails in production when required vars are missing", () => {
    expect(() => parseEnv({ NODE_ENV: "production" })).toThrow();
  });

  it("ignores VERITAS_AUTH=off in production", () => {
    const env = parseEnv({
      NODE_ENV: "production",
      VERITAS_ADMIN_PASSWORD_HASH: makeHash("pw"),
      VERITAS_SESSION_SECRET: "a".repeat(32),
      VERITAS_SECRET_KEY: "b".repeat(16),
      VERITAS_AUTH: "off",
    });
    expect(env.authBypass).toBe(false);
  });
});

describe("auth and proxy", () => {
  it("verifies scrypt password and signed session cookies", () => {
    const hash = makeHash("secret-pass");
    expect(verifyPassword("secret-pass", hash)).toBe(true);
    expect(verifyPassword("wrong", hash)).toBe(false);

    const cookie = signSessionCookie(1000);
    expect(verifySessionCookie(cookie, 1001)).toBe(true);
    expect(verifySessionCookie(`${cookie}x`, 1001)).toBe(false);
    expect(verifySessionCookie(cookie, 1000 + 13 * 3600)).toBe(false);
  });

  it("throttles after 5 failures within 15 minutes", () => {
    const ip = "10.0.0.99";
    clearAuthThrottle(ip);
    for (let i = 0; i < 5; i++) recordAuthFailure(ip, 10_000 + i);
    expect(checkThrottle(ip, 10_100).allowed).toBe(false);
    expect(checkThrottle(ip, 10_100 + 16 * 60 * 1000).allowed).toBe(true);
  });

  it("redirects unauthenticated pages, 401s unauthenticated APIs, and blocks cross-origin POST", () => {
    const pageRes = proxy(new NextRequest("http://localhost:3000/"));
    expect(pageRes.status).toBe(307);
    expect(pageRes.headers.get("location")).toContain("/login");

    const apiRes = proxy(new NextRequest("http://localhost:3000/api/projects"));
    expect(apiRes.status).toBe(401);

    const crossRes = proxy(
      new NextRequest("http://localhost:3000/api/projects", {
        method: "POST",
        headers: { host: "localhost:3000", origin: "https://evil.example", cookie: `${SESSION_COOKIE}=${signSessionCookie()}` },
      }),
    );
    expect(crossRes.status).toBe(403);
  });
});
