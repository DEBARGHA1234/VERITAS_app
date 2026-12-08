"use client";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field } from "@/components/ui/Field";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { apiJson } from "@/lib/client";
import type { ConnectorField } from "@/lib/connectors/types";

export type ConnectionItem = {
  id: string; label: string; helpText: string; fields: readonly ConnectorField[];
  connected: boolean; meta: Record<string, unknown> | null; createdAt: string | null;
};

function ConnFields({ conn, vals, setVals }: { conn: ConnectionItem; vals: Record<string, string>; setVals: (fn: (p: Record<string, string>) => Record<string, string>) => void }) {
  return (
    <>
      {conn.fields.map((f) => (
        <Field key={f.key} label={f.label} htmlFor={`${conn.id}-${f.key}`}>
          <input id={`${conn.id}-${f.key}`} type={f.secret ? "password" : "text"} required={f.required} placeholder={f.placeholder} value={vals[f.key] ?? ""} onChange={(e) => setVals((prev) => ({ ...prev, [f.key]: e.target.value }))} className="rounded-lg border border-border-plum px-3 py-1.5 text-sm text-plum" />
        </Field>
      ))}
    </>
  );
}

function ConnectorCard({ conn, onChanged }: { conn: ConnectionItem; onChanged: () => void }) {
  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const identity = String(conn.meta?.login ?? conn.meta?.identity ?? "");

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const data = await apiJson<{ identity: string }>("/api/connections", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: conn.id, credentials: vals }) }).finally(() => setBusy(false));
    if (!data) return;
    toast.success(`${conn.label} connected as ${data.identity}`);
    setVals({});
    onChanged();
  }

  return (
    <Card title={conn.label} actions={<Badge status={conn.connected ? "PASS" : "UNKNOWN"} label={conn.connected ? "Connected" : "Disconnected"} />}>
      <p className="text-xs text-muted-plum mb-3">{conn.helpText}</p>
      {conn.connected && <div className="mb-3 text-sm bg-lav rounded-lg px-3 py-2 flex items-center justify-between"><span>Signed in as <strong>{identity}</strong></span><span className="text-xs text-muted-plum"><TimeAgo iso={conn.createdAt} /></span></div>}
      <form onSubmit={save} className="flex flex-col gap-3">
        <ConnFields conn={conn} vals={vals} setVals={setVals} />
        <div className="flex items-center gap-2 pt-1">
          <Button type="submit" variant="primary" disabled={busy}>{busy ? "Testing..." : "Save and test"}</Button>
          {conn.connected && <Button type="button" variant="ghost" onClick={() => setConfirmOpen(true)}>Disconnect</Button>}
        </div>
      </form>
      <ConfirmDialog open={confirmOpen} onOpenChange={setConfirmOpen} title={`Disconnect ${conn.label}?`} description="The stored token will be deleted from this host." confirmLabel="Disconnect" onConfirm={async () => { if (await apiJson(`/api/connections/${conn.id}`, { method: "DELETE" })) { toast.success(`${conn.label} disconnected`); onChanged(); } }} />
    </Card>
  );
}

export function ConnectionsView({ initial }: { initial: ConnectionItem[] }) {
  const [items, setItems] = useState(initial);
  async function reload() {
    const data = await apiJson<{ connections: ConnectionItem[] }>("/api/connections");
    if (data) setItems(data.connections);
  }
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-bold text-plum">Connections</h1>
      <div className="grid gap-5 md:grid-cols-2">{items.map((c) => <ConnectorCard key={c.id} conn={c} onChanged={() => void reload()} />)}</div>
    </div>
  );
}
