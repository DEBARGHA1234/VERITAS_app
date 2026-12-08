import { getDb } from "../db";
import { fetchJson } from "../http";
import { decryptSecret } from "../secrets";
import type { ConnectorDef } from "./types";

const base = () => process.env.VERCEL_API_URL || "https://api.vercel.com";

function getCreds(): { token: string; teamId?: string } | null {
  const row = getDb().prepare("SELECT secret_enc FROM connections WHERE id = 'vercel'").get() as { secret_enc: string } | undefined;
  return row ? (JSON.parse(decryptSecret(row.secret_enc)) as { token: string; teamId?: string }) : null;
}

function vercelGet<T>(path: string, creds: { token: string; teamId?: string }, params: Record<string, string> = {}) {
  const url = new URL(`${base()}${path}`);
  if (creds.teamId) url.searchParams.set("teamId", creds.teamId);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return fetchJson<T>(url.toString(), { headers: { Authorization: `Bearer ${creds.token}` } });
}

export const vercelConnector: ConnectorDef = {
  id: "vercel",
  label: "Vercel",
  helpText: "Personal or team access token (read-only). Optional Team ID scopes projects and production deployments.",
  fields: [
    { key: "token", label: "Access Token", secret: true, required: true, placeholder: "vcp_..." },
    { key: "teamId", label: "Team ID (optional)", secret: false, required: false, placeholder: "team_..." },
  ],
  async test(credentials) {
    const data = await vercelGet<{ user: { username?: string; email?: string } }>("/v2/user", { token: credentials.token, teamId: credentials.teamId || undefined });
    const identity = data.user.username || data.user.email || "vercel-user";
    return { identity, meta: { identity, teamId: credentials.teamId || null } };
  },
};

export async function findVercelProject(repo: string): Promise<string | null> {
  const creds = getCreds();
  if (!creds) return null;
  let until: string | undefined;
  for (let page = 0; page < 10; page++) {
    const params: Record<string, string> = { limit: "100", ...(until ? { until } : {}) };
    const data = await vercelGet<{ projects: Array<{ id: string; link?: { type?: string; org?: string; repo?: string } }>; pagination?: { next?: number | null } }>("/v10/projects", creds, params);
    const match = data.projects.find((p) => p.link?.type === "github" && `${p.link.org}/${p.link.repo}`.toLowerCase() === repo.toLowerCase());
    if (match) return match.id;
    if (!data.pagination?.next) break;
    until = String(data.pagination.next);
  }
  return null;
}

export async function getProdDeployment(projectId: string) {
  const creds = getCreds();
  if (!creds) return null;
  const data = await vercelGet<{ deployments: Array<{ uid: string; url: string; state?: string; readyState?: string; createdAt?: number; created?: number; meta?: { githubCommitSha?: string } }> }>("/v7/deployments", creds, { projectId, target: "production", limit: "1" });
  const d = data.deployments[0];
  if (!d) return null;
  const ts = d.createdAt ?? d.created ?? null;
  return { uid: d.uid, url: d.url, state: d.state ?? d.readyState ?? "UNKNOWN", createdAt: ts ? new Date(ts).toISOString() : null, commitSha: d.meta?.githubCommitSha ?? null };
}
