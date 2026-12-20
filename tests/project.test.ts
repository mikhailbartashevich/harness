import { existsSync, rmSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { git, output, probe, save, text, write } from "../src/runtime.js";
import { inspect } from "../src/setup/project.js";
import { selection } from "../src/setup/selection.js";
import { installArgs, nodePin } from "../src/setup/toolchain.js";
import { cli, sandbox, shim } from "./sandbox.js";

sandbox();
it("installs a local npm dependency, reuses it and restores it offline", () => {
  save("lib/package.json", { name: "local-demo", version: "1.0.0" });
  save("package.json", {
    name: "fixture",
    version: "1.0.0",
    dependencies: { "local-demo": "file:lib" },
    scripts: { typecheck: "tsc", lint: "eslint" },
  });
  output("npm", ["install", "--package-lock-only", "--offline", "--ignore-scripts"]);
  git("add", ".");
  git("commit", "-qm", "fixture");
  const lock = text("package-lock.json");
  const prepare = () => output(cli, ["prepare"]);
  expect(prepare()).toContain("Preparing dependencies");
  expect(existsSync("node_modules/local-demo")).toBe(true);
  expect(prepare()).not.toContain("Preparing dependencies");
  rmSync("node_modules", { recursive: true });
  expect(prepare()).toContain("Preparing dependencies");
  expect(existsSync("node_modules/local-demo")).toBe(true);
  expect(text("package-lock.json")).toBe(lock);
  expect(git("status", "--porcelain")).toBe("");
}, 30000);
it("consults Codex only on a cache miss and invalidates after manifest changes", async () => {
  save("package.json", {
    scripts: { lint: "eslint", "verify:typing": "node tools/check-types.mjs" },
  });
  git("add", ".");
  shim(
    "codex",
    `echo "$@" >> "$HOME/calls"
while [ "$1" != -o ]; do shift; done
echo '{"manager":"npm","typecheck":"verify:typing","blocker":""}' > "$2"`,
  );
  const { prepare } = await import("../src/setup/project.js");
  for (let i = 0; i < 2; i++)
    expect((await prepare()).typecheck).toEqual(["npm", "run", "verify:typing"]);
  expect(text("../calls").match(/read-only/g)).toHaveLength(1);
  expect(text("../calls")).toContain("model_reasoning_effort=");
  write(".nvmrc", process.versions.node);
  git("add", ".nvmrc");
  await prepare();
  expect(text("../calls").match(/read-only/g)).toHaveLength(2);
}, 15000);
it("rejects invented commands from an agent and never caches them", async () => {
  shim(
    "codex",
    `while [ "$1" != -o ]; do shift; done
echo '{"manager":"npm","lint":"touch unexpected","blocker":""}' > "$2"`,
  );
  const { askSetup } = await import("../src/setup/project.js");
  await expect(
    askSetup({ scripts: { check: "eslint" } }, ["lint"], "npm", "../cache"),
  ).rejects.toThrow("safe project commands");
  expect(existsSync("../cache")).toBe(false);
  expect(existsSync("unexpected")).toBe(false);
});
it("keeps candidate lists narrow and removes obvious secrets", () => {
  const { validate, prompt } = selection(
    {
      verify: "eslint src",
      ship: "npm publish",
      fix: "eslint --fix src",
      watch: "tsc --watch",
      login: "token=private",
      "x;cmd": "true",
    },
    ["lint"],
    "npm",
  );
  expect(prompt).not.toContain("private");
  for (const lint of ["ship", "fix", "watch", "x;cmd", ";echo", ""])
    expect(validate({ manager: "npm", lint, blocker: "" })).toBeNull();
  expect(validate({ manager: "npm", lint: "verify", blocker: "missing" })).toBeNull();
  expect(validate({ manager: "npm", lint: "verify", blocker: "", extra: "x" })).toBeNull();
});
it("detects aliases and explicit overrides without a model", () => {
  expect(
    inspect({ scripts: { "type-check": "tsc", "lint:ci": "eslint", "test:ci": "vitest run" } })
      .selected,
  ).toEqual({ typecheck: "type-check", lint: "lint:ci", test: "test:ci" });
  expect(inspect({ scripts: {} }, { typecheck: ["true"], lint: ["true"] }).missing).toEqual([]);
  expect(inspect({ scripts: { lint: "eslint --fix ." } }).missing).toContain("lint");
});
it("resolves manager precedence and Node pins", () => {
  write("package-lock.json", "{}");
  write("pnpm-lock.yaml", "");
  expect(inspect({ scripts: {} }).manager).toBeUndefined();
  expect(inspect({ scripts: {}, packageManager: "pnpm@9.1.0+sha512.xyz" })).toMatchObject({
    manager: "pnpm",
    version: "9.1.0",
  });
  expect(nodePin({ scripts: {}, engines: { node: "22.x" } })).toBe("22");
  write(".nvmrc", "v22.10.0 # pin");
  expect(nodePin({ scripts: {}, volta: { node: "20" } })).toBe("22.10.0");
});
it.each([
  ["npm", true, "10", "ci"],
  ["npm", false, "10", "install --no-package-lock"],
  ["pnpm", true, "9", "install --frozen-lockfile"],
  ["pnpm", false, "9", "install --lockfile=false"],
  ["yarn", true, "1.22", "install --frozen-lockfile"],
  ["yarn", true, "4.9", "install --immutable"],
  ["bun", true, "1", "install --frozen-lockfile"],
  ["bun", false, "1", "install --no-save"],
] as const)("uses %s locked=%s version=%s", (manager, locked, version, expected) => {
  expect(installArgs(manager, locked, version).join(" ")).toBe(expected);
});
it("leaves a dirty project alone during setup", () => {
  write("package.json", "{}");
  shim("codex", "exit 5");
  expect(output(cli, ["prepare"])).toContain("Local edits");
  expect(git("status", "--porcelain")).toBe("?? package.json");
});
it("does not save a project without a manifest", () => {
  expect(probe(cli, ["prepare"]).stderr).toContain("No project manifest");
  expect(existsSync("../.config/harness/config.json")).toBe(false);
});
it("removes service credentials from project commands", async () => {
  for (const key of ["GH_TOKEN", "GITHUB_TOKEN", "LINEAR_API_KEY", "CODER_SESSION_TOKEN"])
    vi.stubEnv(key, "sensitive");
  const { checked } = await import("../src/runtime.js");
  expect(
    await checked("node", ["-e", "console.log(Object.values(process.env).includes('sensitive'))"]),
  ).toBe("false");
});
it("selects an unambiguous TypeScript project script and Oxc tools without Codex", () => {
  const plan = inspect({
    scripts: { "verify:app": "tsc --noEmit -p tsconfig.app.json" },
    devDependencies: { oxlint: "1", oxfmt: "1" },
  });
  expect(plan.missing).toEqual([]);
  expect(plan.selected.typecheck).toBe("verify:app");
  expect(plan.fallback.lint).toContain("--deny-warnings");
  expect(plan.fallback.format).toContain("--check");
});
it("avoids a second formatter check when lint already includes it", () => {
  const plan = inspect({
    scripts: { lint: "oxlint && oxfmt --check ." },
    devDependencies: { oxfmt: "1" },
  });
  expect(plan.fallback.format).toBeUndefined();
});
it("formats only staged source files and handles spaces", async () => {
  const { formatPatch } = await import("../src/delivery/format.js");
  const { symlinkSync, mkdirSync } = await import("node:fs");
  const { root } = await import("../src/runtime.js");
  mkdirSync("node_modules/.bin", { recursive: true });
  symlinkSync(root + "/node_modules/.bin/oxfmt", "node_modules/.bin/oxfmt");
  write("new file.ts", "const a=1");
  write("other.ts", "const b=2");
  write("README.md", "  untouched  ");
  git("add", "new file.ts", "README.md");
  await formatPatch();
  expect(text("new file.ts")).toBe("const a = 1;\n");
  expect(text("other.ts")).toBe("const b=2");
  expect(text("README.md")).toBe("  untouched  ");
});
