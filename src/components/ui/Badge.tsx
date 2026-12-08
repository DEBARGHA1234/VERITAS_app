import { STATUS_MAP, toStatusKind } from "./styles";

export function Badge({ status, label }: { status: string; label?: string }) {
  const kind = toStatusKind(status);
  const { cls, Icon } = STATUS_MAP[kind];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label ?? status}</span>
    </span>
  );
}
