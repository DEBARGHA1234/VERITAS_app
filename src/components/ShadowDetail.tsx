"use client";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Table, type Column } from "@/components/ui/Table";
import type { ShadowResult } from "@/lib/engines/shadow";

const DECISION_STATUS: Record<string, string> = { REAUDIT: "FAIL", INHERITED: "PARTIAL", SAFE: "PASS" };

function ClaimDecisionCell({ c, delta }: { c: ShadowResult["claims"][number]; delta: number }) {
  const label = c.decision === "INHERITED"
    ? `Inherited (statistical: ε=${c.epsilon}, δ=${delta}, n=${c.n})`
    : `${c.decision} (${c.reason})`;
  return <Badge status={DECISION_STATUS[c.decision] ?? "UNKNOWN"} label={label} />;
}

export function ShadowDetail({ shadow, delta }: { shadow: ShadowResult; delta: number }) {
  const claimCols: Column<ShadowResult["claims"][number]>[] = [
    { key: "id", label: "Claim", sortValue: (c) => c.id, render: (c) => <span className="font-semibold">{c.id} · {c.name}</span> },
    { key: "dec", label: "Declared", render: (c) => (c.declared ? "Yes" : "No") },
    { key: "n", label: "Probes n", sortValue: (c) => c.n, render: (c) => c.n + (c.unpaired > 0 ? ` (+${c.unpaired} unpaired)` : "") },
    { key: "k", label: "Flips k", sortValue: (c) => c.k, render: (c) => c.k },
    { key: "ub", label: "Upper bound", render: (c) => (c.upperBound === null ? "—" : c.upperBound.toFixed(5)) },
    { key: "eps", label: "Epsilon", render: (c) => c.epsilon },
    { key: "res", label: "Decision", render: (c) => <ClaimDecisionCell c={c} delta={delta} /> },
  ];

  const probeCols: Column<ShadowResult["probeDiffs"][number]>[] = [
    { key: "id", label: "Probe ID", sortValue: (p) => p.id, render: (p) => <span className="font-mono text-xs">{p.id}</span> },
    { key: "claim", label: "Claim", sortValue: (p) => p.claim, render: (p) => p.claim },
    { key: "slice", label: "Slice", render: (p) => p.slice },
    { key: "base", label: "Base", render: (p) => <span className="font-mono text-xs">{p.baseOutput ?? "—"}</span> },
    { key: "head", label: "Head", render: (p) => <span className="font-mono text-xs">{p.headOutput ?? "—"}</span> },
    { key: "status", label: "Status", render: (p) => p.unpaired ? <Badge status="PARTIAL" label="Unpaired" /> : p.flip ? <Badge status="FAIL" label="Flip" /> : <Badge status="PASS" label="Match" /> },
  ];

  return (
    <div className="flex flex-col gap-4">
      <Card title="Shadow (DIR) claim impact">
        {shadow.probeNote && <p className="mb-3 text-sm bg-lav border-l-2 border-purple px-3 py-2 rounded-r">{shadow.probeNote}</p>}
        <Table rows={shadow.claims} columns={claimCols} rowKey={(c) => c.id} />
      </Card>
      {shadow.probeDiffs.length > 0 && (
        <Card title={`Probe diffs (showing ${Math.min(200, shadow.probeDiffs.length)} of ${shadow.probeDiffs.length})`}>
          <Table rows={shadow.probeDiffs.slice(0, 200)} columns={probeCols} rowKey={(p) => p.id} />
        </Card>
      )}
    </div>
  );
}

