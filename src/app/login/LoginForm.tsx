"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";

async function submitLogin(password: string): Promise<string | null> {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  return `${res.status}: ${data.error ?? "Login failed"}`;
}

export function LoginForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const err = await submitLogin(password).finally(() => setBusy(false));
    if (err) { setError(err); toast.error(err); return; }
    router.push("/");
    router.refresh();
  }

  return (
    <Card title="Sign in to VERITAS Console" className="w-full max-w-sm">
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field label="Admin password" htmlFor="password" error={error}>
          <input id="password" type="password" required autoFocus value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-lg border border-border-plum px-3 py-2 text-sm text-plum" />
        </Field>
        <Button type="submit" variant="primary" disabled={busy}>{busy ? "Signing in..." : "Sign in"}</Button>
      </form>
    </Card>
  );
}
