import { z } from "zod";
import { getEnv } from "@/lib/env";
import { addProject, listProjects } from "@/lib/projects";
import { route } from "@/lib/route";

const Body = z.object({ repo: z.string().min(1) });

export const GET = route(async () => ({ projects: listProjects(), allowRepoCommands: getEnv().allowRepoCommands }));

export const POST = route(async (_req, { body }) => ({ project: await addProject(body.repo) }), Body);
