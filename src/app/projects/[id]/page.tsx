import { notFound } from "next/navigation";
import { ProjectShell } from "@/components/ProjectShell";
import { getRepoInfo, listBranches } from "@/lib/connectors/github";
import { getProject } from "@/lib/projects";

export const dynamic = "force-dynamic";

export default async function ProjectPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; base?: string; head?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  let project;
  try { project = getProject(id); } catch { notFound(); }
  const [info, branches] = await Promise.all([
    getRepoInfo(project.repo).catch(() => ({ canWriteIssues: false })),
    listBranches(project.repo).catch(() => [project.default_branch]),
  ]);
  return (
    <ProjectShell
      project={project}
      branches={branches}
      canWriteIssues={info.canWriteIssues}
      initialTab={sp.tab}
      initialBase={sp.base}
      initialHead={sp.head}
    />
  );
}

