import { createHash } from "node:crypto";
import { createReadStream, readdirSync } from "node:fs";
import path from "node:path";
import { artifactDigest, isLfsPointer, type ArtifactFile } from "./digest";
import { readBlob, hashBlobStream, listTree } from "./git";
import { DEFAULT_CONFIG, mergeConfig } from "./claims";
import { classifyPath, type SlotName } from "./slots";

export type SlotArtifacts = { status: "present" | "not_applicable"; digest: string | null; files: ArtifactFile[] };

function finalizeSlots(grouped: Record<SlotName, ArtifactFile[]>): Record<SlotName, SlotArtifacts> {
  const build = (slot: SlotName): SlotArtifacts => {
    const files = grouped[slot];
    return files.length > 0 ? { status: "present", digest: artifactDigest(files), files } : { status: "not_applicable", digest: null, files: [] };
  };
  return { adapter: build("adapter"), weights: build("weights"), tokenizer: build("tokenizer"), config: build("config"), prompt: build("prompt") };
}

export async function loadCommitConfig(repoDir: string, sha: string) {
  try { return mergeConfig(JSON.parse((await readBlob(repoDir, sha, "veritas.config.json")).toString("utf8"))); }
  catch { return DEFAULT_CONFIG; }
}

export async function inspectCommitArtifacts(
  repoDir: string,
  sha: string,
  globs?: Partial<Record<SlotName, string[]>>,
): Promise<Record<SlotName, SlotArtifacts>> {
  const tree = await listTree(repoDir, sha);
  const grouped: Record<SlotName, ArtifactFile[]> = { adapter: [], weights: [], tokenizer: [], config: [], prompt: [] };
  const lfs: string[] = [];
  for (const entry of tree) {
    const slot = classifyPath(entry.path, globs);
    if (!slot) continue;
    const { sha256, isLfs } = await hashBlobStream(repoDir, sha, entry.path);
    if (isLfs) lfs.push(entry.path);
    grouped[slot].push({ path: entry.path, sha256, size: entry.size });
  }
  if (lfs.length > 0) throw new Error(`Git LFS pointer files cannot be hashed: ${lfs.join(", ")}`);
  return finalizeSlots(grouped);
}

function hashFileStream(absPath: string): Promise<{ sha256: string; size: number; isLfs: boolean }> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    let size = 0;
    let head = Buffer.alloc(0);
    const stream = createReadStream(absPath);
    stream.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (head.length < 64) head = Buffer.concat([head, chunk.subarray(0, 64 - head.length)]);
      hash.update(chunk);
    });
    stream.on("error", reject);
    stream.on("end", () => resolve({ sha256: hash.digest("hex"), size, isLfs: isLfsPointer(head) }));
  });
}

function walkFiles(dir: string, prefix = ""): string[] {
  const out: string[] = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === ".git") continue;
    const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
    if (ent.isDirectory()) out.push(...walkFiles(path.join(dir, ent.name), rel));
    else if (ent.isFile()) out.push(rel);
  }
  return out;
}

export async function inspectWorktreeArtifacts(
  dir: string,
  globs?: Partial<Record<SlotName, string[]>>,
): Promise<Record<SlotName, SlotArtifacts>> {
  const grouped: Record<SlotName, ArtifactFile[]> = { adapter: [], weights: [], tokenizer: [], config: [], prompt: [] };
  for (const rel of walkFiles(dir)) {
    const slot = classifyPath(rel, globs);
    if (!slot) continue;
    const { sha256, size, isLfs } = await hashFileStream(path.join(dir, rel));
    if (isLfs) throw new Error(`Git LFS pointer file cannot be loaded: ${rel}`);
    grouped[slot].push({ path: rel, sha256, size });
  }
  return finalizeSlots(grouped);
}
