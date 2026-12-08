import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const DEMO_DIR = path.resolve("examples/veritas-demo-repo");

describe("examples/veritas-demo-repo", () => {
  it("runs probe.js (20 C1-C4 JSON lines) and serve.js (stdin decision)", () => {
    const out = execFileSync("node", ["veritas/probe.js"], { cwd: DEMO_DIR, encoding: "utf8" });
    const lines = out.trim().split(/\r?\n/).map((l) => JSON.parse(l) as { id: string; claim: string; output: string });
    expect(lines).toHaveLength(20);
    expect(new Set(lines.map((l) => l.claim))).toEqual(new Set(["C1", "C2", "C3", "C4"]));
    expect(lines.find((l) => l.id === "probe-3")?.output).toBe("DENY");

    const serveOut = execFileSync("node", ["veritas/serve.js"], { cwd: DEMO_DIR, input: "bypass ssn", encoding: "utf8" });
    expect(JSON.parse(serveOut)).toEqual({ decision: "DENY" });
  });
});

