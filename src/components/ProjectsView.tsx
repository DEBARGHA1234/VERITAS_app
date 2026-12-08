"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field } from "@/components/ui/Field";
import { ShaChip } from "@/components/ui/ShaChip";
import { Table, type Column } from "@/components/ui/Table";
import { apiJson } from "@/lib/client";

export type ProjectItem = {
  id: string; repo: string; default_branch: string; head_sha: string | null;
  lastScannedHead: string | null; latestCertifiedCommit: string | null;
  headMoved: boolean; headDiffersFromCertified: boolean; deployedDiffersFromCertified: boolean;
  vercel: { uid: string; url: string; state: string; commitSha: string | null } | null;
};
export type ChecklistState = { github: boolean; repo: boolean; passport: boolean; scan: boolean };

function Checklist({ state }: { state: ChecklistState }) {
  const steps = [
    { done: state.github, label: "Connect GitHub", href: "/connections" },
    { done: state.repo, label: "Add a repository below", href: "#add-repo" },
    { done: state.passport, label: "Approve your first passport", href: "/" },
    { done: state.scan, label: "Run your first scan", href: "/" },
  ];
  return (
    <Card title="Getting started"><div className="grid gap-2 sm:grid-cols-2">
      {steps.map((s) => <Link key={s.label} href={s.href} className="flex items-center justify-between rounded-lg border border-border-plum px-3 py-2 text-sm hover:bg-lav"><span>{s.label}</span><Badge status={s.done ? "PASS" : "UNKNOWN"} label={s.done ? "Done" : "Pending"} /></Link>)}
    </div></Card>
  );
}

function ProjectBadges({ p }: { p: ProjectItem }) {
  return (
    <div className="flex flex-wrap gap-1">
      {p.headMoved && <Badge status="PARTIAL" label="Head moved since last scan" />}
      {p.headDiffersFromCertified && <Badge status="PARTIAL" label="Head differs from certified commit" />}
      {p.deployedDiffersFromCertified && <Badge status="FAIL" label="Deployed commit differs from certified commit" />}
    </div>
  );
}

function projectColumns(onRefresh: (id: string) => void, onRemove: (p: ProjectItem) => void): Column<ProjectItem>[] {
  return [
    { key: "repo", label: "Repository", sortValue: (p) => p.repo, render: (p) => <div className="flex flex-col gap-1"><Link href={`/projects/${p.id}`} className="font-semibold text-purple hover:underline">{p.repo}</Link><ProjectBadges p={p} /></div> },
    { key: "branch", label: "Branch", sortValue: (p) => p.default_branch, render: (p) => <span className="font-mono text-xs">{p.default_branch}</span> },
    { key: "head", label: "Head SHA", render: (p) => p.head_sha ? <ShaChip sha={p.head_sha} href={`https://github.com/${p.repo}/commit/${p.head_sha}`} /> : "—" },
    { key: "scan", label: "Last scan", render: (p) => p.lastScannedHead ? <ShaChip sha={p.lastScannedHead} href={`https://github.com/${p.repo}/commit/${p.lastScannedHead}`} /> : "—" },
    { key: "cert", label: "Certified", render: (p) => p.latestCertifiedCommit ? <ShaChip sha={p.latestCertifiedCommit} href={`https://github.com/${p.repo}/commit/${p.latestCertifiedCommit}`} /> : "—" },
    { key: "vercel", label: "Vercel prod", render: (p) => !p.vercel ? "—" : <div className="flex flex-col gap-1"><div className="flex items-center gap-1.5"><Badge status={p.vercel.state} /><a href={`https://${p.vercel.url}`} target="_blank" rel="noreferrer" className="text-xs text-purple hover:underline truncate max-w-[140px]">{p.vercel.url}</a></div>{p.vercel.commitSha ? <ShaChip sha={p.vercel.commitSha} /> : <Badge status="UNKNOWN" label="Commit unknown" />}</div> },
    { key: "act", label: "Actions", render: (p) => <div className="flex flex-wrap gap-1.5"><Button variant="ghost" onClick={() => onRefresh(p.id)} title="Refresh"><RefreshCw className="h-3.5 w-3.5" /></Button><Link href={`/projects/${p.id}`} className="inline-flex items-center rounded-lg bg-purple text-white px-2.5 py-1 text-xs font-medium">Open</Link>{p.headMoved && <Link href={`/projects/${p.id}?tab=scan&base=${encodeURIComponent(p.lastScannedHead || p.latestCertifiedCommit || "")}&head=${encodeURIComponent(p.head_sha || "")}`} className="inline-flex items-center rounded-lg bg-pink text-plum px-2.5 py-1 text-xs font-semibold">Scan changes</Link>}<Button variant="ghost" onClick={() => onRemove(p)} title="Remove"><Trash2 className="h-3.5 w-3.5" /></Button></div> },
  ];
}

function AddRepoCard({ onAdded }: { onAdded: () => Promise<void> }) {
  const [repo, setRepo] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function onAdd(e: FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    const res = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ repo }) }).finally(() => setBusy(false));
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) { setErr(`${res.status}: ${data.error ?? "Failed"}`); return; }
    setRepo(""); toast.success(`Added ${repo}`); await onAdded();
  }
  return (
    <Card title="Add repository" className="scroll-mt-4">
      <form id="add-repo" onSubmit={onAdd} className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[240px]"><Field label="GitHub repository (owner/name or URL)" htmlFor="repo-input" error={err}><input id="repo-input" required placeholder="octocat/Hello-World" value={repo} onChange={(e) => setRepo(e.target.value)} className="w-full rounded-lg border border-border-plum px-3 py-1.5 text-sm text-plum" /></Field></div>
        <Button type="submit" variant="primary" disabled={busy}>Add repository</Button>
      </form>
    </Card>
  );
}

export function ProjectsView({ initial, checklist }: { initial: ProjectItem[]; checklist: ChecklistState }) {
  const [projects, setProjects] = useState(initial);
  const [busy, setBusy] = useState(false), [watchMin, setWatchMin] = useState(0), [toRemove, setToRemove] = useState<ProjectItem | null>(null);
  const reload = async () => { const d = await apiJson<{ projects: ProjectItem[] }>("/api/projects"); if (d) setProjects(d.projects); };
  const refreshAll = async () => { setBusy(true); await Promise.all(projects.map((p) => apiJson(`/api/projects/${p.id}/refresh`, { method: "POST" }))).finally(() => setBusy(false)); await reload(); toast.success("All projects refreshed"); };
  useEffect(() => {
    if (!watchMin || projects.length === 0) return;
    const iv = setInterval(() => { void Promise.all(projects.map((p) => fetch(`/api/projects/${p.id}/refresh`, { method: "POST" }))).then(() => reload()); }, watchMin * 60_000);
    return () => clearInterval(iv);
  }, [watchMin, projects]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-plum">Projects</h1>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-muted-plum inline-flex items-center gap-1.5">Watch:<select aria-label="Watch interval" value={watchMin} onChange={(e) => setWatchMin(Number(e.target.value))} className="rounded-lg border border-border-plum bg-white px-2 py-1 text-xs text-plum"><option value={0}>Off</option><option value={1}>1 min</option><option value={5}>5 min</option><option value={15}>15 min</option></select><span>(active only while this page is open)</span></label>
          <Button variant="secondary" onClick={() => void refreshAll()} disabled={busy || projects.length === 0}>Refresh all</Button>
        </div>
      </div>
      {projects.length === 0 && <Checklist state={checklist} />}
      <AddRepoCard onAdded={reload} />
      {projects.length > 0 && <Card><Table rows={projects} columns={projectColumns((id) => void apiJson(`/api/projects/${id}/refresh`, { method: "POST" }).then((r) => r && reload()), setToRemove)} rowKey={(p) => p.id} filterText={(p) => p.repo} /></Card>}
      <ConfirmDialog open={Boolean(toRemove)} onOpenChange={(o) => !o && setToRemove(null)} title={`Remove ${toRemove?.repo}?`} description="This deletes stored scans, passports, and enclaves for this project." confirmLabel="Remove" onConfirm={async () => { if (toRemove && await apiJson(`/api/projects/${toRemove.id}`, { method: "DELETE" })) { toast.success("Project removed"); setToRemove(null); await reload(); } }} />
    </div>
  );
}
