import { expect, it } from "vitest";
import { Acceptance, checkScope } from "../src/delivery/acceptance.js";
import { probe, save, write } from "../src/runtime.js";
import { cli, sandbox, shim } from "./sandbox.js";

sandbox();
const issue = "ENG-42";
const file = ".harness/acceptance/ENG-42.json";
const test = {
  id: "AC-1",
  kind: "vitest",
  name: "editor retries",
  expect: "Keep the name after a failed save",
};
const story = { id: "AC-2", kind: "story", name: "compare", expect: "Match the approved image" };
const report = "artifacts/vitest.json";
function output(...statuses: string[]) {
  return {
    success: true,
    testResults: [
      { assertionResults: statuses.map((status) => ({ fullName: test.name, status })) },
    ],
  };
}
const writeTests = async (...statuses: string[]) => {
  save(report, output(...statuses));
  return "";
};

it("requires both fresh reports and resets the previous pass on retry", async () => {
  save(file, [test, story]);
  const gate = new Acceptance(issue);
  await gate.capture("test", () => writeTests("passed"));
  expect(gate.evaluate().error).toContain(story.name);
  await gate.capture("storybook", async () => {
    save("artifacts/stories/results.json", { compare: true });
    return "";
  });
  expect(gate.evaluate().complete).toBe(true);
  await gate.capture("test", async () => "");
  expect(gate.evaluate().error).toContain(test.name);
});
it.each(
  [[], ["skipped"], ["pending"], ["failed"], ["passed", "passed"]].map((statuses) => ({
    statuses,
  })),
)("rejects $statuses results", async ({ statuses }) => {
  save(file, [test]);
  const gate = new Acceptance(issue);
  await gate.capture("test", () => writeTests(...statuses));
  expect(gate.evaluate().complete).toBe(false);
});
it("rejects changed criteria or reused test names", () => {
  save(file, [test]);
  const gate = new Acceptance(issue);
  save(file, [test, { ...test, id: "AC-2" }]);
  expect(() => gate.evaluate()).toThrow(/changed/);
  expect(() => new Acceptance(issue)).toThrow(/unique/);
});
it("keeps subjective items visible and refuses standalone verification", () => {
  save(file, [{ ...story, kind: "manual" }]);
  save(".harness.json", { checks: { typecheck: ["gate"], lint: ["gate"] } });
  shim("gate", "exit 0");
  const result = probe(cli, ["verify", issue]);
  expect(result.stdout).toContain("[manual]");
  expect(result.failed).toBe(true);
});
it("does not accept stale reports or a report produced by the wrong step", async () => {
  save(file, [test]);
  const gate = new Acceptance(issue);
  await gate.capture("lint", () => writeTests("passed"));
  await gate.capture("test", async () => "");
  expect(gate.evaluate().complete).toBe(false);
  await gate
    .capture("test", async () => {
      write(report, "{");
      return "";
    })
    .then((error) => expect(error).toContain("Invalid"));
  expect(gate.evaluate().complete).toBe(false);
});
it("requires a literal true for the expected visual flag", async () => {
  save(file, [story]);
  const gate = new Acceptance(issue);
  for (const value of [{ other: true }, { compare: false }, { compare: "true" }]) {
    await gate.capture("storybook", async () => {
      save("artifacts/stories/results.json", value);
      return "";
    });
    expect(gate.evaluate().complete).toBe(false);
  }
});
it("collects plain Vitest output outside the checkout", async () => {
  const { Acceptance } = await import("../src/delivery/acceptance.js");
  save("package.json", { scripts: { test: "vitest run" } });
  const gate = new Acceptance(issue);
  const command: [string, ...string[]] = ["npm", "run", "test"];
  expect(gate.configure({ test: command })).toBe(true);
  expect(command).toContain("--reporter=json");
  gate.freeze([test]);
  const restored = new Acceptance(issue);
  restored.restore();
  expect(restored.describe()).toContain(test.name);
});
it("checks exact scoped paths, including both sides of renames", () => {
  const allowed = ["src/a.ts", "src/b.ts"];
  expect(checkScope(["src/a.ts", "src/b.ts", ""], allowed)).toBe("");
  expect(checkScope(["src/a.ts", "src/a.ts.bak"], allowed)).toContain("src/a.ts.bak");
  expect(checkScope(["src/a.ts", "tests/a.ts"], allowed)).toContain("tests/a.ts");
  expect(checkScope(["tests/a.ts"], [])).toBe("");
});
