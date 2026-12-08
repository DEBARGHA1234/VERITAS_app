"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { HistoryTab } from "./HistoryTab";
import { PassportsTab } from "./PassportsTab";
import { RuntimeTab } from "./RuntimeTab";
import { ScanTab } from "./ScanTab";

type TabId = "scan" | "passports" | "history" | "runtime";
const TAB_ITEMS: ReadonlyArray<{ id: TabId; label: string }> = [
  { id: "scan", label: "Scan" },
  { id: "passports", label: "Passports" },
  { id: "history", label: "History" },
  { id: "runtime", label: "Runtime" },
];

export function ProjectShell({ project, branches, canWriteIssues, initialTab, initialBase, initialHead }: {
  project: { id: string; repo: string; default_branch: string; head_sha: string | null };
  branches: string[]; canWriteIssues: boolean; initialTab?: string; initialBase?: string; initialHead?: string;
}) {
  const startTab = TAB_ITEMS.some((t) => t.id === initialTab) ? (initialTab as TabId) : "scan";
  const [tab, setTab] = useState<TabId>(startTab);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-plum">{project.repo}</h1>
        <Badge status="UNKNOWN" label={`branch: ${project.default_branch}`} />
      </div>
      <Tabs items={TAB_ITEMS} active={tab} onChange={setTab} />
      {tab === "scan" && <ScanTab projectId={project.id} branches={branches} defaultBranch={project.default_branch} canWriteIssues={canWriteIssues} initialBase={initialBase} initialHead={initialHead} />}
      {tab === "passports" && <PassportsTab projectId={project.id} repo={project.repo} defaultBranch={project.default_branch} />}
      {tab === "history" && <HistoryTab projectId={project.id} />}
      {tab === "runtime" && <RuntimeTab projectId={project.id} />}
    </div>
  );
}

