export function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="bg-white rounded-[12px] border border-border-plum px-4 py-3">
      <div className="text-xs text-muted-plum">{label}</div>
      <div className="text-lg font-semibold text-plum mt-0.5 tabular-nums">{value}</div>
      {hint && <div className="text-xs text-muted-plum mt-0.5">{hint}</div>}
    </div>
  );
}
