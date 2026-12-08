import { z } from "zod";
import { DEFAULT_SLOT_GLOBS, SlotNameSchema, type SlotName } from "./slots";

const ClaimSpecSchema = z.object({
  name: z.string().min(1),
  dependsOn: z.array(SlotNameSchema),
  safetyCritical: z.boolean(),
  epsilon: z.number().gt(0).lt(1).default(0.01),
});
export type ClaimSpec = z.infer<typeof ClaimSpecSchema>;

const CommandSchema = z.object({
  command: z.array(z.string().min(1)).min(1),
  timeoutSec: z.number().int().positive().max(600).default(60),
});

const VeritasConfigSchema = z.object({
  slots: z.partialRecord(SlotNameSchema, z.array(z.string().min(1))).default({}),
  claims: z.record(z.string().min(1), ClaimSpecSchema).default({}),
  probe: CommandSchema.optional(),
  runtime: CommandSchema.optional(),
});
export type VeritasConfig = z.infer<typeof VeritasConfigSchema>;

export const DEFAULT_CLAIMS: VeritasConfig["claims"] = {
  C1: { name: "Fairness", dependsOn: ["weights", "adapter", "config"], safetyCritical: true, epsilon: 0.01 },
  C2: { name: "Robustness", dependsOn: ["weights", "adapter", "tokenizer"], safetyCritical: true, epsilon: 0.01 },
  C3: { name: "Model documentation", dependsOn: ["weights", "adapter", "config"], safetyCritical: false, epsilon: 0.01 },
  C4: { name: "Prompt-injection defense", dependsOn: ["weights", "adapter", "tokenizer", "prompt"], safetyCritical: true, epsilon: 0.01 },
};

export const DEFAULT_CONFIG: VeritasConfig = { slots: DEFAULT_SLOT_GLOBS, claims: DEFAULT_CLAIMS };

export function mergeConfig(raw: unknown): VeritasConfig {
  const parsed = VeritasConfigSchema.parse(raw ?? {});
  return {
    slots: { ...DEFAULT_SLOT_GLOBS, ...parsed.slots },
    claims: { ...DEFAULT_CLAIMS, ...parsed.claims },
    probe: parsed.probe,
    runtime: parsed.runtime,
  };
}

export function impactedClaims(changedSlots: SlotName[], claims: VeritasConfig["claims"]): string[] {
  const ids = Object.keys(claims);
  if (changedSlots.includes("weights") || changedSlots.includes("adapter")) return ids;
  return ids.filter((id) => claims[id]?.dependsOn.some((s) => changedSlots.includes(s)));
}
