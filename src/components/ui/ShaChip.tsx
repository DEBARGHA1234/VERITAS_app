import { ExternalLink } from "lucide-react";
import { CopyButton } from "./CopyButton";

export function ShaChip({ sha, href, length = 8 }: { sha: string; href?: string; length?: number }) {
  const short = sha.slice(0, length);
  return (
    <span className="inline-flex items-center gap-1 rounded bg-lav px-2 py-0.5 font-mono text-xs text-plum">
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="text-purple hover:underline inline-flex items-center gap-1">
          {short}
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      ) : (
        <span title={sha}>{short}</span>
      )}
      <CopyButton value={sha} label={`Copy ${short}`} />
    </span>
  );
}
