import { Octokit } from "@octokit/rest";
import { getDb } from "../db";
import { HttpError } from "../http";
import { decryptSecret } from "../secrets";
import type { ConnectorDef } from "./types";

function client(token?: string): Octokit {
  return new Octokit({ auth: token || undefined, baseUrl: process.env.GITHUB_API_URL || "https://api.github.com" });
}

function mapGitHubError(err: unknown): never {
  const e = err as { status?: number; message?: string };
  const status = typeof e.status === "number" ? e.status : 500;
  throw new HttpError(status, `${status}: ${e.message ?? "GitHub API error"}`);
}

export function getGitHubToken(): string | undefined {
  const row = getDb().prepare("SELECT secret_enc FROM connections WHERE id = 'github'").get() as { secret_enc: string } | undefined;
  if (!row) return undefined;
  const creds = JSON.parse(decryptSecret(row.secret_enc)) as { token?: string };
  return creds.token || undefined;
}

export const githubConnector: ConnectorDef = {
  id: "github",
  label: "GitHub",
  helpText: "Fine-grained PAT: Metadata: read, Contents: read, Issues: write (optional). Public repos work without a token (60 req/hr vs 5,000 authenticated).",
  fields: [{ key: "token", label: "Fine-grained PAT", secret: true, required: true, placeholder: "github_pat_..." }],
  async test(credentials) {
    try {
      const res = await client(credentials.token).rest.users.getAuthenticated();
      const scopes = res.headers["x-oauth-scopes"] ?? null;
      return { identity: res.data.login, meta: { login: res.data.login, scopes } };
    } catch (err) { mapGitHubError(err); }
  },
};

export async function getRepoInfo(repo: string) {
  const [owner, name] = repo.split("/");
  const token = getGitHubToken();
  try {
    const { data, headers } = await client(token).rest.repos.get({ owner, repo: name });
    const scopes = headers["x-oauth-scopes"];
    const canWriteIssues = Boolean(token) && (!scopes || /\b(repo|public_repo)\b/.test(scopes));
    return { defaultBranch: data.default_branch, canWriteIssues };
  } catch (err) { mapGitHubError(err); }
}

export async function listBranches(repo: string): Promise<string[]> {
  const [owner, name] = repo.split("/");
  try {
    const { data } = await client(getGitHubToken()).rest.repos.listBranches({ owner, repo: name, per_page: 100 });
    return data.map((b) => b.name);
  } catch (err) { mapGitHubError(err); }
}

export async function createGitHubIssue(repo: string, title: string, body: string) {
  const [owner, name] = repo.split("/");
  const token = getGitHubToken();
  if (!token) throw new HttpError(403, "Connect GitHub with Issues: write permission");
  try {
    const { data } = await client(token).rest.issues.create({ owner, repo: name, title, body });
    return { number: data.number, url: data.html_url };
  } catch (err) { mapGitHubError(err); }
}
