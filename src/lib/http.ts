export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

function errorMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object") return fallback;
  const obj = body as { message?: string; error?: { message?: string } | string };
  if (typeof obj.error === "string") return obj.error;
  return obj.error?.message ?? obj.message ?? fallback;
}

export async function fetchJson<T>(url: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  const { timeoutMs = 15_000, ...rest } = init ?? {};
  const res = await fetch(url, { ...rest, signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  let body: unknown = {};
  if (text) {
    try { body = JSON.parse(text); } catch { body = { message: text.slice(0, 200) }; }
  }
  if (!res.ok) throw new HttpError(res.status, `${res.status}: ${errorMessage(body, res.statusText)}`);
  return body as T;
}
