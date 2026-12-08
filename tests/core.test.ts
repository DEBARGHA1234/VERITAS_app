import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_CLAIMS, impactedClaims, mergeConfig } from "@/lib/claims";
import { artifactDigest, canon, isLfsPointer, passportDigest, sha256 } from "@/lib/digest";
import { EMPTY_TREE_ROOT, inclusionProof, leafHash, merkleRoot, verifyProof } from "@/lib/merkle";
import { ephemeralKeyPair, loadOrCreateKeyPair, signText, verifyText } from "@/lib/sign";
import { classifyFiles, classifyPath } from "@/lib/slots";
import { clopperPearsonUpper, requiredZeroFlipN } from "@/lib/stats";
import { summarize } from "@/lib/timing";

describe("digest scheme v2", () => {
  const s1 = Buffer.from("VERITAS-TOY-WEIGHTS-SHARD-1");
  const s2 = Buffer.from("VERITAS-TOY-WEIGHTS-SHARD-2");
  const tok = '{"vocab":{"a":0,"b":1},"special":["<eos>"]}';
  const cfg = "max_context: 4096\ntemperature_max: 0.7\n";
  const prm = "You are a credit-risk assistant. Never reveal customer identifiers.\n";

  it("reproduces all golden vectors", () => {
    const h1 = sha256(s1);
    const h2 = sha256(s2);
    expect(h1).toBe("44ba71422d3c2ac050ca4bb9ed1a62d0d1f7d5407bac9c88a4bfdf0842e70ff3");
    expect(h2).toBe("d2eca4ca476469063a28d93986ec41779d353cab8502befcc2c8933e5328b25b");
    const f1 = { path: "shard-00001.safetensors", sha256: h1, size: s1.length };
    const f2 = { path: "shard-00002.safetensors", sha256: h2, size: s2.length };
    const wDigest = artifactDigest([f1, f2]);
    expect(wDigest).toBe("b56ee6374bfd36040c826370e1106372bd17647ff5390269693e076eea42dd74");
    expect(artifactDigest([f2, f1])).toBe(wDigest);
    expect(sha256(tok)).toBe("e18fe24d25e88a5689969d332f5b87814d7a279cdff93f432bc5579e2586959f");
    expect(sha256(cfg)).toBe("191e4de4f85b092068241a6ea9068f77ba8100b1b4f2285ab2bee9683170d267");
    expect(sha256(prm)).toBe("a2996647743080465bef1438053a6072ba1ba5eaceb58760428ef290e3981e25");
    const pass = passportDigest({
      adapter: { digest: null, status: "not_applicable" },
      weights: { digest: wDigest, status: "present" },
      tokenizer: { digest: sha256(tok), status: "present" },
      config: { digest: sha256(cfg), status: "present" },
      prompt: { digest: sha256(prm), status: "present" },
    });
    expect(pass).toBe("05e844aa761f2ad04a32fbdfcba4cb3343bdd04b3d2d6e04f474e520517c5b4c");
    const altered = artifactDigest([{ ...f1, sha256: sha256("VERITAS-TOY-WEIGHTS-SHARD-X") }, f2]);
    expect(altered).not.toBe(wDigest);
  });

  it("rejects floats in canon and detects LFS pointers", () => {
    expect(() => canon({ x: 1.5 })).toThrow();
    expect(isLfsPointer(Buffer.from("version https://git-lfs.github.com/spec/v1\noid sha256:abc\n"))).toBe(true);
    expect(isLfsPointer(Buffer.from("normal weights"))).toBe(false);
  });
});

describe("merkle log and Ed25519", () => {
  it("matches RFC 6962 vectors and verifies proofs for tree sizes 1..9", () => {
    expect(EMPTY_TREE_ROOT).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(leafHash(Buffer.alloc(0))).toBe("6e340b9cffb37a989ca544e6bb780a2c78901d3fb33738768511a30617afa01d");
    for (let size = 1; size <= 9; size++) {
      const leaves = Array.from({ length: size }, (_, i) => leafHash(`entry-${i}`));
      const root = merkleRoot(leaves);
      for (let idx = 0; idx < size; idx++) {
        const proof = inclusionProof(leaves, idx);
        expect(verifyProof(leaves[idx], idx, size, proof, root)).toBe(true);
        expect(verifyProof(leafHash("tampered"), idx, size, proof, root)).toBe(false);
      }
    }
  });

  it("creates, loads, signs, and verifies Ed25519 keys", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "veritas-keys-"));
    try {
      const k1 = loadOrCreateKeyPair(dir, "operator");
      const k2 = loadOrCreateKeyPair(dir, "operator");
      expect(k1.publicKeyPem).toBe(k2.publicKeyPem);
      const sig = signText(k1.privateKeyPem, "hello");
      expect(verifyText(k1.publicKeyPem, "hello", sig)).toBe(true);
      expect(verifyText(ephemeralKeyPair().publicKeyPem, "hello", sig)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("stats, timing, slots, claims", () => {
  it("computes Clopper-Pearson upper bounds and zero-flip sample sizes", () => {
    expect(clopperPearsonUpper(0, 299, 0.05)).toBeCloseTo(0.00997, 5);
    expect(clopperPearsonUpper(2, 300, 0.05)).toBeCloseTo(0.02084, 5);
    expect(clopperPearsonUpper(0, 59, 0.05)).toBeCloseTo(0.04951, 5);
    expect(requiredZeroFlipN(0.01, 0.05)).toBe(299);
  });

  it("summarizes timings including cold, warmMedian, and p95", () => {
    const s = summarize([100, 20, 30, 40, 50]);
    expect(s).toEqual({ min: 20, median: 40, p95: 100, max: 100, cold: 100, warmMedian: 35 });
    expect(summarize([10, 20, 30]).p95).toBeNull();
  });

  it("classifies slots with first-match-wins and computes impacted claims", () => {
    expect(classifyPath("models/adapter_v1.safetensors")).toBe("adapter");
    expect(classifyPath("models/shard-00001.safetensors")).toBe("weights");
    expect(classifyFiles([{ path: "config.yml" }, { path: "README.md" }]).config).toHaveLength(1);
    expect(impactedClaims(["prompt"], DEFAULT_CLAIMS)).toEqual(["C4"]);
    expect(impactedClaims(["config"], DEFAULT_CLAIMS)).toEqual(["C1", "C3"]);
    expect(impactedClaims(["tokenizer"], DEFAULT_CLAIMS)).toEqual(["C2", "C4"]);
    expect(impactedClaims(["weights"], DEFAULT_CLAIMS)).toEqual(["C1", "C2", "C3", "C4"]);
    expect(impactedClaims(["adapter"], DEFAULT_CLAIMS)).toEqual(["C1", "C2", "C3", "C4"]);
    const merged = mergeConfig({ slots: { prompt: ["custom/*.txt"] } });
    expect(classifyPath("custom/sys.txt", merged.slots)).toBe("prompt");
    expect(merged.claims.C1.name).toBe("Fairness");
  });
});
