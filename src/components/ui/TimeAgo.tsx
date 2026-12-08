"use client";
import { useEffect, useState } from "react";

const UNITS: Array<[number, string]> = [[60, "sec"], [60, "min"], [24, "hr"], [30, "day"]];

function formatRelative(msDiff: number): string {
  let diff = Math.max(0, Math.floor(msDiff / 1000));
  let unit = "sec";
  for (const [step, nextUnit] of UNITS) {
    if (diff < step) { unit = nextUnit; break; }
    diff = Math.floor(diff / step);
    unit = nextUnit;
  }
  return diff === 0 && unit === "sec" ? "just now" : `${diff} ${unit} ago`;
}

export function TimeAgo({ iso }: { iso: string | null | undefined }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const t0 = setTimeout(update, 0);
    const iv = setInterval(update, 30_000);
    return () => { clearTimeout(t0); clearInterval(iv); };
  }, []);
  if (!iso) return <span className="text-muted-plum">—</span>;
  const date = new Date(iso);
  const label = now === null ? date.toISOString().slice(0, 16).replace("T", " ") : formatRelative(now - date.getTime());
  return <time dateTime={date.toISOString()} title={date.toISOString()}>{label}</time>;
}
