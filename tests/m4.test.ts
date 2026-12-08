import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GET as healthGet } from "@/app/api/health/route";
import { createGitHubIssue, getRepoInfo, githubConnector, listBranches } from "@/lib/connectors/github";
import { findVercelProject, getProdDeployment, vercelConnector } from "@/lib/connectors/vercel";
import { closeDb, getDb } from "@/lib/db";
import { parseRepoInput } from "@/lib/projects";
import { decryptSecret, encryptSecret } from "@/lib/secrets";

const servers: http.Server[] = [];
const temps: string[] = [];

afterEach(async () => {
  closeDb();
  delete process.env.VERITAS_DATA_DIR;
  delete process.env.VERITAS_SECRET_KEY;
  delete process.env.GITHUB_API_URL;
  delete process.env.VERCEL_API_URL;
  while (temps.length > 0) rmSync(temps.pop()!, { recursive: true, force: true });
  await Promise.all(servers.splice(0).map((s) => new Promise((r) => s.close(r))));
});

function startStub(handler: (req: http.IncomingMessage, res: http.ServerResponse) => void): Promise<string> {
  return new Promise((resolve) => {
    const srv = http.createServer(handler);
    servers.push(srv);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address() as { port: number };
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
}

describe("secrets, connectors, repo validation, and health", () => {
  it("encrypts and decrypts tokens with AES-256-GCM", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "veritas-sec-"));
    temps.push(dir);
    process.env.VERITAS_DATA_DIR = dir;
    const enc = encryptSecret("ghp_super_secret_token");
    expect(enc).not.toContain("ghp_super_secret_token");
    expect(decryptSecret(enc)).toBe("ghp_super_secret_token");
    expect(() => decryptSecret(enc.slice(0, -2) + "xx")).toThrow();
  });

  it("parses GitHub and Vercel connector responses via local HTTP stubs", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "veritas-conn-"));
    temps.push(dir);
    process.env.VERITAS_DATA_DIR = dir;
    process.env.VERITAS_SECRET_KEY = "test-secret-key-for-aes-gcm";
    const ghUrl = await startStub((req, res) => {
      res.setHeader("Content-Type", "application/json");
      if (req.url === "/user") { res.setHeader("x-oauth-scopes", "repo"); res.end(JSON.stringify({ login: "octo" })); }
      else if (req.url === "/repos/Org/Repo") res.end(JSON.stringify({ default_branch: "main" }));
      else if (req.url?.startsWith("/repos/Org/Repo/branches")) res.end(JSON.stringify([{ name: "main" }, { name: "dev" }]));
      else if (req.method === "POST" && req.url === "/repos/Org/Repo/issues") { res.statusCode = 201; res.end(JSON.stringify({ number: 7, html_url: "https://github.com/Org/Repo/issues/7" })); }
      else { res.statusCode = 404; res.end("{}"); }
    });
    const vcUrl = await startStub((req, res) => {
      res.setHeader("Content-Type", "application/json");
      if (req.url?.startsWith("/v2/user")) res.end(JSON.stringify({ user: { username: "v-admin" } }));
      else if (req.url?.startsWith("/v10/projects") && !req.url.includes("until=")) {
        res.end(JSON.stringify({ projects: [{ id: "p0", link: { type: "github", org: "other", repo: "x" } }], pagination: { next: 123 } }));
      } else if (req.url?.startsWith("/v10/projects") && req.url.includes("until=123")) {
        res.end(JSON.stringify({ projects: [{ id: "p-match", link: { type: "github", org: "org", repo: "repo" } }], pagination: { next: null } }));
      } else if (req.url?.startsWith("/v7/deployments")) {
        res.end(JSON.stringify({ deployments: [{ uid: "d1", url: "app.vercel.app", readyState: "READY", created: 1700000000000, meta: {} }] }));
      }
    });
    process.env.GITHUB_API_URL = ghUrl;
    process.env.VERCEL_API_URL = vcUrl;

    const ghTest = await githubConnector.test({ token: "tok" });
    expect(ghTest.identity).toBe("octo");
    const vcTest = await vercelConnector.test({ token: "vtok", teamId: "t1" });
    expect(vcTest.identity).toBe("v-admin");

    const db = getDb();
    db.prepare("INSERT INTO connections (id, secret_enc, meta, created_at) VALUES (?, ?, ?, ?)").run("github", encryptSecret(JSON.stringify({ token: "tok" })), "{}", "now");
    db.prepare("INSERT INTO connections (id, secret_enc, meta, created_at) VALUES (?, ?, ?, ?)").run("vercel", encryptSecret(JSON.stringify({ token: "vtok", teamId: "t1" })), "{}", "now");

    expect(await getRepoInfo("Org/Repo")).toEqual({ defaultBranch: "main", canWriteIssues: true });
    expect(await listBranches("Org/Repo")).toEqual(["main", "dev"]);
    expect(await createGitHubIssue("Org/Repo", "t", "b")).toEqual({ number: 7, url: "https://github.com/Org/Repo/issues/7" });
    expect(await findVercelProject("Org/Repo")).toBe("p-match");
    const dep = await getProdDeployment("p-match");
    expect(dep?.state).toBe("READY");
    expect(dep?.commitSha).toBeNull();
  });

  it("validates repo strings and passes /api/health", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "veritas-health-"));
    temps.push(dir);
    process.env.VERITAS_DATA_DIR = dir;
    expect(parseRepoInput("https://github.com/octocat/Hello-World.git")).toBe("octocat/Hello-World");
    expect(() => parseRepoInput("bad repo")).toThrow();
    const res = await healthGet();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; git: string };
    expect(body.ok).toBe(true);
    expect(body.git).toContain("git version");
  });
});
