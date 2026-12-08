import type { ReactNode } from "react";

export function EmptyState({ title, description, action }: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="bg-white rounded-[12px] border border-dashed border-border-plum p-8 text-center flex flex-col items-center gap-2">
      <p className="text-sm font-semibold text-plum">{title}</p>
      {description && <p className="text-sm text-muted-plum max-w-md">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
