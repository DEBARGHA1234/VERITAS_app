import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { getEnv } from "./env";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS connections (id TEXT PRIMARY KEY, secret_enc TEXT NOT NULL, meta TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, repo TEXT NOT NULL UNIQUE, default_branch TEXT NOT NULL, vercel_project_id TEXT, trusted_cmd_hash TEXT, head_sha TEXT, vercel_data TEXT, refreshed_at TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS passports (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, commit_sha TEXT NOT NULL, digest_scheme TEXT NOT NULL, passport_digest TEXT NOT NULL, parent_digest TEXT, artifacts TEXT NOT NULL, status TEXT NOT NULL, approved_by TEXT, approved_at TEXT, signature TEXT, log_index INTEGER);
CREATE TABLE IF NOT EXISTS log_leaves (idx INTEGER PRIMARY KEY, leaf_hash TEXT NOT NULL, payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS scans (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, base_sha TEXT NOT NULL, head_sha TEXT NOT NULL, options TEXT NOT NULL, status TEXT NOT NULL, phase TEXT, error TEXT, setup_ms REAL, env TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT);
CREATE TABLE IF NOT EXISTS scan_runs (scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE, engine TEXT NOT NULL, run_index INTEGER NOT NULL, total_ms REAL NOT NULL, phases TEXT NOT NULL, cold INTEGER NOT NULL, PRIMARY KEY (scan_id, engine, run_index));
CREATE TABLE IF NOT EXISTS scan_results (scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE, engine TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY (scan_id, engine));
CREATE TABLE IF NOT EXISTS enclaves (id TEXT PRIMARY KEY, passport_id TEXT NOT NULL REFERENCES passports(id) ON DELETE CASCADE, ref TEXT NOT NULL, commit_sha TEXT NOT NULL, measurement TEXT NOT NULL, quote TEXT NOT NULL, started_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS nonces (nonce TEXT PRIMARY KEY, issued_at INTEGER NOT NULL, consumed_by TEXT);
CREATE TABLE IF NOT EXISTS receipts (id TEXT PRIMARY KEY, enclave_id TEXT NOT NULL REFERENCES enclaves(id) ON DELETE CASCADE, nonce TEXT NOT NULL UNIQUE, receipt TEXT NOT NULL, signature TEXT NOT NULL, output_hash TEXT NOT NULL, signed_at INTEGER NOT NULL, last_result TEXT, last_verified_at TEXT);
`;

const g = globalThis as { __veritasDb?: { dir: string; db: Database.Database } };

export function getDb(): Database.Database {
  const dir = getEnv().dataDir;
  if (g.__veritasDb && g.__veritasDb.dir === dir) return g.__veritasDb.db;
  closeDb();
  mkdirSync(dir, { recursive: true });
  const db = new Database(path.join(dir, "veritas.db"));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  g.__veritasDb = { dir, db };
  return db;
}

export function closeDb(): void {
  if (g.__veritasDb) { g.__veritasDb.db.close(); g.__veritasDb = undefined; }
}

export function getSetting(key: string): string | null {
  const row = getDb().prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setSetting(key: string, value: string): void {
  getDb().prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}
