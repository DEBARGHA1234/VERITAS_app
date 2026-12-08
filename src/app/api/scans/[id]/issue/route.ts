import { createGitHubIssue } from "@/lib/connectors/github";
import { HttpError } from "@/lib/http";
import { route } from "@/lib/route";
import { getScanDetail } from "@/lib/scan";

export const POST = route(async (_req, { params }) => {
  const s = getScanDetail((await params).id) as { repo: string; base_sha: string; head_sha: string; setup_ms: number; summaries: Record<string, { median: number; min: number; max: number }>; results: { shadow?: { claims: Array<{ id: string; name: string; decision: string; reason: string; n: number; k: number; upperBound: number | null }> }; lineByLine?: { declaredClaims: string[]; totalPlaces: number } } } | null;
  if (!s) throw new HttpError(404, "Scan not found");
  const claimsMd = s.results.shadow?.claims.filter((c) => c.decision === "REAUDIT").map((c) => `- **${c.id} (${c.name})**: ${c.decision} (${c.reason}; n=${c.n}, k=${c.k}, upper=${c.upperBound?.toFixed(5) ?? "n/a"})`).join("\n")
    ?? s.results.lineByLine?.declaredClaims.map((c) => `- **${c}** (declared)`).join("\n") ?? "None";
  const timingMd = Object.entries(s.summaries).map(([e, t]) => `| ${e} | ${t.median.toFixed(1)} ms | ${t.min.toFixed(1)}–${t.max.toFixed(1)} ms |`).join("\n");
  const body = `### Impacted Claims (${s.base_sha.slice(0, 7)}..${s.head_sha.slice(0, 7)})\n${claimsMd}\n\n### Timing (setup ${s.setup_ms.toFixed(1)} ms)\n| Engine | Median | Min–Max |\n|---|---|---|\n${timingMd}`;
  return { issue: await createGitHubIssue(s.repo, `VERITAS re-audit: ${s.base_sha.slice(0, 7)}..${s.head_sha.slice(0, 7)}`, body) };
});
