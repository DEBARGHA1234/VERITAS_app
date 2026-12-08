import { randomBytes, scryptSync } from "node:crypto";

const pw = process.argv[2];
if (!pw) {
  console.error("Usage: npm run hash-password -- <password>");
  process.exit(1);
}
const salt = randomBytes(16).toString("hex");
const derived = scryptSync(pw, salt, 64).toString("hex");
console.log(`scrypt$${salt}$${derived}`);
