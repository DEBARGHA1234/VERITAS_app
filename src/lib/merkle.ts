import { sha256 } from "./digest";

export const EMPTY_TREE_ROOT = sha256(Buffer.alloc(0));

export function leafHash(entry: string | Buffer): string {
  const bytes = Buffer.isBuffer(entry) ? entry : Buffer.from(entry, "utf8");
  return sha256(Buffer.concat([Buffer.from([0x00]), bytes]));
}

function nodeHash(leftHex: string, rightHex: string): string {
  return sha256(Buffer.concat([Buffer.from([0x01]), Buffer.from(leftHex, "hex"), Buffer.from(rightHex, "hex")]));
}

function splitPow2(n: number): number {
  return 1 << (31 - Math.clz32(n - 1));
}

export function merkleRoot(leaves: string[]): string {
  if (leaves.length === 0) return EMPTY_TREE_ROOT;
  if (leaves.length === 1) return leaves[0];
  const k = splitPow2(leaves.length);
  return nodeHash(merkleRoot(leaves.slice(0, k)), merkleRoot(leaves.slice(k)));
}

export function inclusionProof(leaves: string[], index: number): string[] {
  if (index < 0 || index >= leaves.length) throw new Error("Merkle index out of range");
  if (leaves.length <= 1) return [];
  const k = splitPow2(leaves.length);
  if (index < k) return [...inclusionProof(leaves.slice(0, k), index), merkleRoot(leaves.slice(k))];
  return [...inclusionProof(leaves.slice(k), index - k), merkleRoot(leaves.slice(0, k))];
}

function evalProof(leaf: string, index: number, size: number, proof: string[]): string | null {
  if (size === 1) return index === 0 && proof.length === 0 ? leaf : null;
  if (proof.length === 0) return null;
  const k = splitPow2(size);
  const sibling = proof[proof.length - 1];
  const rest = proof.slice(0, -1);
  if (index < k) {
    const left = evalProof(leaf, index, k, rest);
    return left ? nodeHash(left, sibling) : null;
  }
  const right = evalProof(leaf, index - k, size - k, rest);
  return right ? nodeHash(sibling, right) : null;
}

export function verifyProof(leaf: string, index: number, treeSize: number, proof: string[], root: string): boolean {
  if (treeSize <= 0 || index < 0 || index >= treeSize) return false;
  return evalProof(leaf, index, treeSize, proof) === root;
}
