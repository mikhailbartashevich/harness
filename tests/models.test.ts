import { expect, it } from "vitest";
import { defaults, modelArgs, work } from "../src/models.js";
import { output, probe, save, text } from "../src/runtime.js";
import { cli, sandbox } from "./sandbox.js";

sandbox();
const read = () => JSON.parse(output(cli, ["models"]));
it("ships a complete routing table without contacting providers", () => {
  expect(read()).toEqual(defaults);
  for (const key of [
    ...work.options,
    "analysis",
    "setup",
    "repair",
    "logicRepair",
    "review",
    "escalation",
    "logicEscalation",
  ] as const) {
    const profile = defaults[key];
    expect(modelArgs(profile)).toEqual([
      "-m",
      profile.model,
      "-c",
      'model_reasoning_effort="' + profile.effort + '"',
    ]);
  }
});
it("persists one override and resets it without losing review or Coder", () => {
  const file = "../.config/harness/config.json";
  const settings = { coder: { workspace: "local", repo: "/code" }, review: { command: ["check"] } };
  save(file, settings);
  output(cli, ["models", "tests", "local-code", "high"]);
  expect(read()).toEqual({ ...defaults, tests: { model: "local-code", effort: "high" } });
  output(cli, ["models", "tests", "--reset"]);
  expect(read()).toEqual(defaults);
  expect(JSON.parse(text(file))).toMatchObject(settings);
});
it.each([
  ["not-a-stage", "good", "medium"],
  ["setup", "--version", "high"],
  ["tests", "model", "very high"],
  ["logic", "model"],
  ["--reset"],
  ["logic", "bad;command", "high"],
])("rejects invalid overrides for %s", (...args) => {
  expect(probe(cli, ["models", ...args]).failed).toBe(true);
  expect(read()).toEqual(defaults);
});
it("rejects conflicting review options", () => {
  expect(probe(cli, ["review", "--codex", "--off"]).failed).toBe(true);
});
