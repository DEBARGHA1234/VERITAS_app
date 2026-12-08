import type { File as DiffFile } from "parse-diff";
import yaml from "yaml";
import { impactedClaims, type VeritasConfig } from "../claims";
import { readBlob } from "../git";
import { classifyPath, type SlotName } from "../slots";

export type LineByLineResult = {
  files: Array<{ path: string; slot: SlotName | null; added: number; removed: number; lines: Array<{ line: number; kind: "added" | "removed" }> }>;
  syntaxErrors: Array<{ file: string; message: string }>;
  changedSlots: SlotName[];
  declaredClaims: string[];
  totalPlaces: number;
};

async function checkSyntax(repoDir: string, headSha: string, filePath: string): Promise<string | null> {
  if (!/\.(json|ya?ml)$/i.test(filePath)) return null;
  try {
    const text = (await readBlob(repoDir, headSha, filePath)).toString("utf8");
    if (filePath.toLowerCase().endsWith(".json")) JSON.parse(text);
    else yaml.parse(text);
    return null;
  } catch (err) {
    return (err as Error).message;
  }
}

export async function runLineByLine(params: {
  repoDir: string;
  headSha: string;
  diff: DiffFile[];
  config: VeritasConfig;
}): Promise<LineByLineResult> {
  const files: LineByLineResult["files"] = [];
  const syntaxErrors: LineByLineResult["syntaxErrors"] = [];
  const slotSet = new Set<SlotName>();
  for (const f of params.diff) {
    const filePath = f.to && f.to !== "/dev/null" ? f.to : (f.from ?? "");
    const slot = classifyPath(filePath, params.config.slots);
    if (slot) slotSet.add(slot);
    const lines = f.chunks.flatMap((c) => c.changes)
      .filter((ch) => ch.add || ch.del)
      .map((ch) => ({ line: ch.ln ?? ch.ln2 ?? ch.ln1 ?? 0, kind: (ch.add ? "added" : "removed") as "added" | "removed" }));
    files.push({ path: filePath, slot, added: f.additions, removed: f.deletions, lines });
    if (!f.deleted) {
      const err = await checkSyntax(params.repoDir, params.headSha, filePath);
      if (err) syntaxErrors.push({ file: filePath, message: err });
    }
  }
  const changedSlots = [...slotSet];
  const totalPlaces = files.reduce((acc, f) => acc + f.lines.length, 0);
  return { files, syntaxErrors, changedSlots, declaredClaims: impactedClaims(changedSlots, params.config.claims), totalPlaces };
}
