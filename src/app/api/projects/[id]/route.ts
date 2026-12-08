import { getRepoInfo } from "@/lib/connectors/github";
import { getEnv } from "@/lib/env";
import { getProject, removeProject } from "@/lib/projects";
import { route } from "@/lib/route";

export const GET = route(async (_req, { params }) => {
  const { id } = await params;
  const project = getProject(id);
  const info = await getRepoInfo(project.repo).catch(() => ({ canWriteIssues: false }));
  return { project, canWriteIssues: info.canWriteIssues, allowRepoCommands: getEnv().allowRepoCommands };
});

export const DELETE = route(async (_req, { params }) => {
  removeProject((await params).id);
  return { ok: true };
});
