import { z } from "zod";
import { loadCommitConfig } from "@/lib/artifacts";
import { getGitHubToken } from "@/lib/connectors/github";
import { sha256 } from "@/lib/digest";
import { getEnv } from "@/lib/env";
import { ensureRepo, resolveCommit } from "@/lib/git";
import { getProject, trustProbeCommand } from "@/lib/projects";
import { route } from "@/lib/route";

const Body = z.object({ cmdHash: z.string().length(64) });

export const GET = route(async (req, { params }) => {
  const proj = getProject((await params).id);
  const ref = req.nextUrl.searchParams.get("ref") || proj.default_branch;
  const repoDir = await ensureRepo(proj.repo, getEnv().dataDir, getGitHubToken());
  const sha = await resolveCommit(repoDir, ref);
  const cfg = await loadCommitConfig(repoDir, sha);
  const cmdHash = cfg.probe ? sha256(JSON.stringify(cfg.probe.command)) : null;
  return { allowRepoCommands: getEnv().allowRepoCommands, command: cfg.probe?.command ?? null, sha, cmdHash, trusted: Boolean(cmdHash && proj.trusted_cmd_hash === cmdHash) };
});

export const POST = route(async (_req, { params, body }) => {
  trustProbeCommand((await params).id, body.cmdHash);
  return { ok: true };
}, Body);
