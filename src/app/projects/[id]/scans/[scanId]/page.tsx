import Link from "next/link";
import { notFound } from "next/navigation";
import { ScanResults, type ScanDetailView } from "@/components/ScanResults";
import { getRepoInfo } from "@/lib/connectors/github";
import { getScanDetail } from "@/lib/scan";

export const dynamic = "force-dynamic";

export default async function ScanReportPage({ params }: { params: Promise<{ id: string; scanId: string }> }) {
  const { id, scanId } = await params;
  const scan = getScanDetail(scanId) as ScanDetailView | null;
  if (!scan) notFound();
  const info = await getRepoInfo(scan.repo).catch(() => ({ canWriteIssues: false }));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-plum">Scan report · {scan.repo}</h1>
        <Link href={`/projects/${id}`} className="text-sm text-purple hover:underline no-print">Back to project</Link>
      </div>
      <ScanResults scan={scan} canWriteIssues={info.canWriteIssues} />
    </div>
  );
}

