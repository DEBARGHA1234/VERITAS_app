import { refreshProject } from "@/lib/projects";
import { route } from "@/lib/route";

export const POST = route(async (_req, { params }) => ({ project: await refreshProject((await params).id) }));
