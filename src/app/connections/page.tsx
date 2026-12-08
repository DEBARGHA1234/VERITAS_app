import { ConnectionsView } from "@/components/ConnectionsView";
import { listConnectionStatuses } from "@/lib/connectors";

export const dynamic = "force-dynamic";

export default function ConnectionsPage() {
  return <ConnectionsView initial={listConnectionStatuses()} />;
}

