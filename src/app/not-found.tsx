import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";

export default function NotFound() {
  return (
    <EmptyState
      title="Page not found"
      description="The requested resource does not exist."
      action={<Link href="/" className="text-sm font-medium text-purple hover:underline">Back to Projects</Link>}
    />
  );
}
