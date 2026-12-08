import path from "node:path";
import { z } from "zod";

const Base = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  VERITAS_ADMIN_PASSWORD_HASH: z.string().optional(),
  VERITAS_SESSION_SECRET: z.string().optional(),
  VERITAS_SECRET_KEY: z.string().optional(),
  VERITAS_DATA_DIR: z.string().min(1).default(".veritas-data"),
  VERITAS_ALLOW_REPO_COMMANDS: z.enum(["0", "1"]).default("0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  VERITAS_AUTH: z.string().optional(),
});

const Prod = z.object({
  VERITAS_ADMIN_PASSWORD_HASH: z.string().regex(/^scrypt\$[0-9a-f]+\$[0-9a-f]+$/),
  VERITAS_SESSION_SECRET: z.string().min(32),
  VERITAS_SECRET_KEY: z.string().min(16),
});

export function parseEnv(raw: NodeJS.ProcessEnv) {
  const b = Base.parse(raw);
  const prod = b.NODE_ENV === "production";
  if (prod) Prod.parse(raw);
  return {
    nodeEnv: b.NODE_ENV, dataDir: path.resolve(b.VERITAS_DATA_DIR), port: b.PORT,
    allowRepoCommands: b.VERITAS_ALLOW_REPO_COMMANDS === "1", authBypass: !prod && b.VERITAS_AUTH === "off",
    adminPasswordHash: b.VERITAS_ADMIN_PASSWORD_HASH ?? "", secretKey: b.VERITAS_SECRET_KEY ?? "",
    sessionSecret: b.VERITAS_SESSION_SECRET ?? "veritas-dev-session-secret-change-in-prod",
  };
}
export const getEnv = () => parseEnv(process.env);
