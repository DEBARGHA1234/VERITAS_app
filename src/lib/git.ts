import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import parseDiff, { type File as DiffFile } from "parse-diff";
import { isLfsPointer } from "./digest";

const execFileAsync = promisify(execFile);

function assertSafeRef(ref: string): string {
  if (!ref || ref.startsWith("-") || /[\s\0]/.test(ref)) throw new Error(`Invalid git ref: ${ref}`);
  return ref;
}

function gitEnv(token?: string): NodeJS.ProcessEnv {
  const base: NodeJS.ProcessEnv = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
  if (!token) return base;
  const auth = Buffer.from(`x-access-token:${token}`).toString("base64");
  return { ...base, GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader", GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${auth}` };
}

async function runGit(args: string[], cwd?: string, token?: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync("git", args, { cwd, env: gitEnv(token), maxBuffer: 25 * 1024 * 1024 });
    return stdout;
  } catch (err) {
    const e = err as { stderr?: string; message?: string };
    const tail = (e.stderr || e.message || "git error").trim().slice(-400);
    throw new Error(`git ${args[0]} failed: ${tail}`);
  }
}

export async function gitVersion(): Promise<string> {
  return (await runGit(["--version"])).trim();
}

export async function lsRemoteHead(repo: string, ref = "HEAD", token?: string): Promise<string> {
  assertSafeRef(ref);
  const out = await runGit(["ls-remote", `https://github.com/${repo}.git`, ref], undefined, token);
  const sha = out.split(/\s+/)[0];
  if (!sha || !/^[0-9a-f]{40}$/i.test(sha)) throw new Error(`No head SHA found for ${repo} ${ref}`);
  return sha;
}

export async function ensureRepo(repo: string, dataDir: string, token?: string): Promise<string> {
  const dir = path.join(dataDir, "repos", `${repo.replace("/", "__")}.git`);
  const url = `https://github.com/${repo}.git`;
  if (!existsSync(dir)) {
    mkdirSync(path.dirname(dir), { recursive: true });
    await runGit(["clone", "--filter=blob:none", "--no-checkout", url, dir], undefined, token);
  }
  await runGit(["fetch", "--prune", "origin", "+refs/heads/*:refs/remotes/origin/*", "+refs/tags/*:refs/tags/*"], dir, token);
  return dir;
}

export async function resolveCommit(repoDir: string, ref: string): Promise<string> {
  assertSafeRef(ref);
  try { return (await runGit(["rev-parse", "--verify", `${ref}^{commit}`], repoDir)).trim(); }
  catch { return (await runGit(["rev-parse", "--verify", `origin/${ref}^{commit}`], repoDir)).trim(); }
}

export async function diffCommits(repoDir: string, baseSha: string, headSha: string): Promise<DiffFile[]> {
  return parseDiff(await runGit(["diff", "-U0", "--no-color", "--no-ext-diff", baseSha, headSha], repoDir));
}

export async function listTree(repoDir: string, sha: string): Promise<Array<{ path: string; size: number }>> {
  const out = await runGit(["ls-tree", "-r", "-l", "-z", sha], repoDir);
  return out.split("\0").filter(Boolean).map((line) => {
    const tab = line.indexOf("\t");
    const size = Number(line.slice(0, tab).trim().split(/\s+/).pop());
    return { path: line.slice(tab + 1), size: Number.isFinite(size) ? size : 0 };
  });
}

export async function readBlob(repoDir: string, sha: string, filePath: string): Promise<Buffer> {
  const { stdout } = await execFileAsync("git", ["cat-file", "blob", `${sha}:${filePath}`], {
    cwd: repoDir, encoding: "buffer", maxBuffer: 10 * 1024 * 1024,
  });
  return stdout;
}

export function hashBlobStream(repoDir: string, sha: string, filePath: string): Promise<{ sha256: string; isLfs: boolean }> {
  return new Promise((resolve, reject) => {
    const child = spawn("git", ["cat-file", "blob", `${sha}:${filePath}`], { cwd: repoDir, shell: false });
    const hash = createHash("sha256");
    let head = Buffer.alloc(0);
    let errTail = "";
    child.stdout.on("data", (chunk: Buffer) => {
      if (head.length < 64) head = Buffer.concat([head, chunk.subarray(0, 64 - head.length)]);
      hash.update(chunk);
    });
    child.stderr.on("data", (c: Buffer) => { errTail = (errTail + c.toString("utf8")).slice(-300); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) reject(new Error(`git cat-file failed: ${errTail}`));
      else resolve({ sha256: hash.digest("hex"), isLfs: isLfsPointer(head) });
    });
  });
}

export async function createWorktree(repoDir: string, workBase: string, sha: string): Promise<string> {
  const dir = path.join(workBase, randomUUID());
  mkdirSync(workBase, { recursive: true });
  await runGit(["-c", "core.autocrlf=false", "worktree", "add", "--detach", dir, sha], repoDir);
  return dir;
}

export async function removeWorktree(repoDir: string, dir: string): Promise<void> {
  await runGit(["worktree", "remove", "--force", dir], repoDir).catch(() => {});
  rmSync(dir, { recursive: true, force: true });
}
