import { createHash } from "node:crypto";
import type { SlotName, SlotStatus } from "./slots";

export type ArtifactFile = { path: string; sha256: string; size: number };

export function sha256(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

function utf8Sort(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

export function canon(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isInteger(value)) throw new Error("canon rejects non-integer numbers");
    return String(value);
  }
  if (Array.isArray(value)) return `[${value.map(canon).join(",")}]`;
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort(utf8Sort);
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canon(obj[k])}`).join(",")}}`;
  }
  throw new Error(`canon rejects unsupported type: ${typeof value}`);
}

export function artifactDigest(files: ArtifactFile[]): string | null {
  if (files.length === 0) return null;
  if (files.length === 1) return files[0].sha256;
  const sorted = [...files].sort((a, b) => utf8Sort(a.path, b.path));
  return sha256(`VERITAS-ARTIFACT-MANIFEST-v2\n${canon({ files: sorted, scheme: "veritas-artifact-manifest-v2" })}`);
}

export function passportDigest(artifacts: Record<SlotName, { digest: string | null; status: SlotStatus }>): string {
  return sha256(`VERITAS-PASSPORT-v2\n${canon({ artifacts, digest_scheme: "veritas-v2" })}`);
}

export function isLfsPointer(buf: Buffer): boolean {
  return buf.subarray(0, 48).toString("utf8").startsWith("version https://git-lfs.github.com/spec/v1");
}
