"use client";
import { useState, type ReactNode } from "react";
import { ArrowUpDown } from "lucide-react";

export type Column<T> = { key: string; label: string; sortValue?: (r: T) => string | number; render: (r: T) => ReactNode };

function applySort<T>(rows: T[], cols: Column<T>[], sort: { key: string; asc: boolean } | null): T[] {
  const fn = sort ? cols.find((c) => c.key === sort.key)?.sortValue : undefined;
  if (!fn || !sort) return rows;
  return [...rows].sort((a, b) => {
    const av = fn(a), bv = fn(b);
    const cmp = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv));
    return sort.asc ? cmp : -cmp;
  });
}

export function Table<T>({ rows, columns, rowKey, filterText }: {
  rows: T[]; columns: Column<T>[]; rowKey: (r: T) => string; filterText?: (r: T) => string;
}) {
  const [sort, setSort] = useState<{ key: string; asc: boolean } | null>(null);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const visible = rows.length > 5 && filterText && q ? rows.filter((r) => filterText(r).toLowerCase().includes(q)) : rows;
  const sorted = applySort(visible, columns, sort);
  return (
    <div className="overflow-x-auto">
      {rows.length > 5 && filterText && (
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter by repository..." aria-label="Filter table" className="mb-3 w-full max-w-xs rounded-lg border border-border-plum bg-white px-3 py-1.5 text-sm text-plum" />
      )}
      <table className="w-full text-left text-sm border-collapse">
        <thead><tr className="bg-lav text-plum border-b border-border-plum">{columns.map((c) => (
          <th key={c.key} className="px-3 py-2 font-semibold whitespace-nowrap">{c.sortValue ? (
            <button type="button" onClick={() => setSort((s) => ({ key: c.key, asc: s?.key === c.key ? !s.asc : true }))} className="inline-flex items-center gap-1 cursor-pointer">{c.label}<ArrowUpDown className="h-3 w-3 text-purple" aria-hidden="true" /></button>
          ) : c.label}</th>
        ))}</tr></thead>
        <tbody>{sorted.map((r) => <tr key={rowKey(r)} className="border-b border-border-plum odd:bg-white even:bg-lav/50">{columns.map((c) => <td key={c.key} className="px-3 py-2.5 align-middle">{c.render(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
