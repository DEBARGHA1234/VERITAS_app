import picomatch from "picomatch";
import { z } from "zod";

export const SLOT_NAMES = ["adapter", "weights", "tokenizer", "config", "prompt"] as const;
export const SlotNameSchema = z.enum(SLOT_NAMES);
export type SlotName = z.infer<typeof SlotNameSchema>;

export const AbsenceReasonSchema = z.enum(["not_applicable", "intentionally_absent"]);
export type SlotStatus = "present" | "not_applicable" | "intentionally_absent";

export const DEFAULT_SLOT_GLOBS: Record<SlotName, string[]> = {
  adapter: ["**/adapter*.safetensors", "**/adapter*.bin", "**/adapter/**"],
  weights: ["**/*.safetensors", "**/*.gguf", "**/*.pt", "**/*.pth", "**/*.onnx", "**/weights.bin"],
  tokenizer: ["**/tokenizer*.json", "**/tokenizer.model"],
  config: ["**/config.{yaml,yml}"],
  prompt: ["**/prompt*.txt", "**/prompts/**"],
};

export function classifyPath(filePath: string, customGlobs?: Partial<Record<SlotName, string[]>>): SlotName | null {
  const norm = filePath.replace(/\\/g, "/").replace(/^\/+/, "");
  for (const slot of SLOT_NAMES) {
    const globs = customGlobs?.[slot] ?? DEFAULT_SLOT_GLOBS[slot];
    if (globs.length > 0 && picomatch.isMatch(norm, globs, { dot: true })) return slot;
  }
  return null;
}

export function classifyFiles<T extends { path: string }>(
  files: T[],
  customGlobs?: Partial<Record<SlotName, string[]>>,
): Record<SlotName, T[]> {
  const grouped: Record<SlotName, T[]> = { adapter: [], weights: [], tokenizer: [], config: [], prompt: [] };
  for (const file of files) {
    const slot = classifyPath(file.path, customGlobs);
    if (slot) grouped[slot].push(file);
  }
  return grouped;
}
