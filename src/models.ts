import { z } from "zod";
import { config, updateConfig } from "./runtime.js";

export const work = z.enum([
  "design",
  "legacy",
  "form",
  "api",
  "logic",
  "tests",
  "story",
  "general",
]);
const stage = work.or(
  z.enum(["setup", "analysis", "review", "repair", "logicRepair", "escalation", "logicEscalation"]),
);
export type Stage = z.infer<typeof stage>;
const profile = z.strictObject({
  model: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/),
  effort: z.enum(["low", "medium", "high", "xhigh", "max", "ultra"]),
});
export type Profile = z.infer<typeof profile>;
const overrides = z.partialRecord(stage, profile);
const astra = { model: "gpt-6.2-astra", effort: "medium" } as const;
const sol = { model: "gpt-6.2-sol", effort: "medium" } as const;
const terra = { model: "gpt-6.1-terra", effort: "medium" } as const;
// Keep the measured policy in the bundle so local and overnight runs share it.
export const defaults: Record<Stage, Profile> = {
  setup: { ...terra, effort: "low" },
  analysis: terra,
  design: astra,
  legacy: astra,
  form: astra,
  api: astra,
  logic: sol,
  general: astra,
  tests: astra,
  story: astra,
  review: { ...astra, effort: "high" },
  repair: terra,
  logicRepair: sol,
  escalation: { ...terra, effort: "high" },
  logicEscalation: { model: "gpt-6.1-sol", effort: "high" },
};
export function profiles() {
  return { ...defaults, ...overrides.parse(config().models ?? {}) };
}
export function modelArgs({ model, effort }: Profile) {
  return ["-m", model, "-c", `model_reasoning_effort="${effort}"`];
}
export function models(name?: string, model?: string, effort?: string, reset = false) {
  if (reset || name) {
    const key = stage.parse(name);
    const current = overrides.parse(config().models ?? {});
    if (reset) {
      if (model || effort) throw Error("Reset one stage without a model or effort");
      delete current[key];
    } else current[key] = profile.parse({ model, effort });
    updateConfig({ models: current });
  }
  console.log(JSON.stringify(profiles(), null, 2));
}
