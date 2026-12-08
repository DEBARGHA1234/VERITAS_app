import { generateKeyPairSync, sign, verify } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export type KeyPair = { publicKeyPem: string; privateKeyPem: string };

export function ephemeralKeyPair(): KeyPair {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  };
}

export function loadOrCreateKeyPair(keyDir: string, name: string): KeyPair {
  const privPath = path.join(keyDir, `${name}.key`);
  const pubPath = path.join(keyDir, `${name}.pub`);
  if (existsSync(privPath) && existsSync(pubPath)) {
    return { privateKeyPem: readFileSync(privPath, "utf8"), publicKeyPem: readFileSync(pubPath, "utf8") };
  }
  mkdirSync(keyDir, { recursive: true, mode: 0o700 });
  const pair = ephemeralKeyPair();
  writeFileSync(privPath, pair.privateKeyPem, { mode: 0o600 });
  writeFileSync(pubPath, pair.publicKeyPem, { mode: 0o644 });
  return pair;
}

export function signText(privateKeyPem: string, message: string): string {
  return sign(null, Buffer.from(message, "utf8"), privateKeyPem).toString("base64");
}

export function verifyText(publicKeyPem: string, message: string, signature: string): boolean {
  try { return verify(null, Buffer.from(message, "utf8"), publicKeyPem, Buffer.from(signature, "base64")); }
  catch { return false; }
}
