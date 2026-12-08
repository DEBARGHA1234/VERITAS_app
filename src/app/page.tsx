import { ProjectsView } from "@/components/ProjectsView";
import { getDb } from "@/lib/db";
import { listProjects } from "@/lib/projects";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const db = getDb();
  const projects = listProjects();
  const github = Boolean(db.prepare("SELECT 1 FROM connections WHERE id = 'github'").get());
  const passport = Boolean(db.prepare("SELECT 1 FROM passports WHERE status = 'APPROVED' LIMIT 1").get());
  const scan = Boolean(db.prepare("SELECT 1 FROM scans LIMIT 1").get());
  return <ProjectsView initial={projects} checklist={{ github, repo: projects.length > 0, passport, scan }} />;
}
