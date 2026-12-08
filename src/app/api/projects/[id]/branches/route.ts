import { listBranches } from "@/lib/connectors/github";
import { getProject } from "@/lib/projects";
import { route } from "@/lib/route";

export const GET = route(async (_req, { params }) => {
  const proj = getProject((await params).id);
  return { branches: await listBranches(proj.repo) };
});
