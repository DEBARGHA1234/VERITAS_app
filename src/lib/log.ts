const SENSITIVE_KEY = /token|secret|password|authorization|cookie/i;
const TOKEN_VALUE = /\b(gh[psou]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+|Bearer\s+\S+)\b/g;

function redact(val: unknown): unknown {
  if (typeof val === "string") return val.replace(TOKEN_VALUE, "[REDACTED]");
  if (!val || typeof val !== "object") return val;
  if (Array.isArray(val)) return val.map(redact);
  return Object.fromEntries(
    Object.entries(val).map(([k, v]) => [k, SENSITIVE_KEY.test(k) ? "[REDACTED]" : redact(v)]),
  );
}

export function log(level: "info" | "warn" | "error", message: string, meta?: Record<string, unknown>) {
  const entry = { time: new Date().toISOString(), level, message, ...(meta ? (redact(meta) as object) : {}) };
  (level === "error" ? console.error : console.log)(JSON.stringify(entry));
}
