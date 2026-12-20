import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { z } from "zod";
import { modelArgs, profiles } from "../models.js";
import {
  argv,
  checked,
  config,
  data,
  git,
  hash,
  home,
  probe,
  readJson,
  save,
  updateConfig,
} from "../runtime.js";
import { candidate, managers, selection, setupArgs } from "./selection.js";
import { dependencies, locks, type Manifest, manifest, tools } from "./toolchain.js";

export const settings = () =>
  z
    .object({
      base: z.string().min(1).optional(),
      branch: z.string().min(1).optional(),
      prepare: argv.optional(),
      checks: z.record(z.string(), argv).default({}),
    })
    .parse(readJson(".harness.json"));
export type Checks = ReturnType<typeof settings>["checks"];
const scripts = {
  typecheck: ["typecheck", "type-check", "check:types", "tsc", "types:check", "check-types"],
  lint: ["lint", "lint:ci", "lint:check"],
  test: ["test:ci", "test"],
  storybook: ["test:stories", "test:storybook"],
};
export function enter(path?: string): void {
  if (path) process.chdir(path.replace(/^~\//, `${home}/`));
  const repo = probe("git", ["rev-parse", "--show-toplevel"]);
  const top = repo.stdout.trim();
  if (
    !path &&
    (repo.failed ||
      (existsSync(join(top, "config/sources.json")) && existsSync(join(top, "docs/setup.md"))))
  ) {
    const target = config().project;
    if (target) {
      enter(target);
      return;
    }
  }
  if (repo.failed)
    throw Error(
      "No project selected. Ask the setup agent to locate or clone the target repository.",
    );
  process.chdir(top);
}
export function isolate(folder: string, notify: (message: string) => void) {
  if (!git("status", "--porcelain")) return;
  const origin = git("remote", "get-url", "origin");
  if (origin !== git("remote", "get-url", "--push", "origin"))
    throw Error("Separate fetch and push targets");
  notify(`Local edits preserved. Working in ${folder}`);
  git("clone", "--quiet", "--no-hardlinks", "--single-branch", "--no-tags", ".", folder);
  const url = origin.startsWith(".") ? resolve(origin) : origin;
  process.chdir(folder);
  git("remote", "set-url", "origin", url);
}
export function fingerprint() {
  const digest = createHash("sha256");
  const names = [
    ...Object.values(locks).flat(),
    "package.json",
    "*/package.json",
    ".nvmrc",
    ".node-version",
    ".yarnrc.yml",
    "pnpm-workspace.yaml",
    ".harness.json",
    ".tool-versions",
    ".github/workflows/*",
  ];
  for (const file of git("ls-files", "-z", "--", ...names).split("\0")) {
    if (file && existsSync(file) && lstatSync(file).isFile())
      digest.update(`${file}\0`).update(readFileSync(file));
  }
  return digest.digest("hex");
}
export function inspect(pkg: Manifest, overrides: Checks = {}) {
  const [declared, pin = ""] = (pkg.packageManager ?? "").split("@");
  const found = managers.filter((m) => locks[m].some((path) => existsSync(path)));
  const manager = declared
    ? z.enum(managers).parse(declared)
    : found.length > 1
      ? undefined
      : (found[0] ?? "npm");
  const selected: Record<string, string> = {};
  for (const [key, names] of Object.entries(scripts)) {
    const script = names.find(
      (name) => Object.hasOwn(pkg.scripts, name) && candidate(name, pkg.scripts[name]),
    );
    if (script) selected[key] = script;
  }
  const fallback: Checks = {};
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  // An unambiguous no-emit script is stronger evidence than a root tsconfig.
  const typed = Object.entries(pkg.scripts).filter(
    ([name, body]) =>
      candidate(name, body) && /^tsc --noEmit(?: (?:-p|--project) [\w./-]+)?$/.test(body.trim()),
  );
  if (!selected.typecheck && typed.length === 1) selected.typecheck = typed[0][0];
  if (existsSync("tsconfig.json")) fallback.typecheck = ["./node_modules/.bin/tsc", "--noEmit"];
  if (deps.oxlint) fallback.lint = ["./node_modules/.bin/oxlint", "--deny-warnings", "."];
  else if (deps.eslint) fallback.lint = ["./node_modules/.bin/eslint", "."];
  else if (deps["@biomejs/biome"]) fallback.lint = ["./node_modules/.bin/biome", "lint", "."];
  if (deps.oxfmt && !/\boxfmt\s+--check\b/.test(pkg.scripts[selected.lint] ?? "")) {
    fallback.format = ["./node_modules/.bin/oxfmt", "--check", "."];
  }
  const missing = ["typecheck", "lint"].filter(
    (k) => !selected[k] && !fallback[k] && !overrides[k],
  );
  return { manager, version: pin.split("+")[0], selected, fallback, missing };
}

// A setup agent may select existing scripts only. Never execute arbitrary model text.
export async function askSetup(
  pkg: Manifest,
  missing: string[],
  manager: string | undefined,
  cache: string,
) {
  const { schema, validate, prompt } = selection(pkg.scripts, missing, manager);
  const previous = validate(readJson(cache));
  if (previous) return previous;
  console.log("Inspecting repository conventions with the setup agent.");
  const dir = mkdtempSync(join(tmpdir(), "harness-setup-"));
  try {
    const spec = join(dir, "schema.json"),
      result = join(dir, "result.json");
    save(spec, schema);
    await checked(
      "codex",
      [...setupArgs(spec, result), ...modelArgs(profiles().setup), "-"],
      prompt,
      300,
    );
    const answer = validate(readJson(result));
    if (!answer) throw Error("Setup agent could not identify safe project commands");
    save(cache, answer);
    return answer;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
export async function prepare() {
  const cfg = settings();
  const pkg = manifest.parse(readJson("package.json"));
  const { manager: detected, version, selected, fallback, missing } = inspect(pkg, cfg.checks);
  const dir = join(data, "projects", hash(process.cwd()).slice(0, 20));
  const key = fingerprint();
  let manager = detected;
  if (!manager || missing.length) {
    const answer = await askSetup(pkg, missing, manager, join(dir, `${key}.json`));
    manager = z.enum(managers).parse(answer.manager);
    for (const name of missing) selected[name] = answer[name];
  }
  const checks: Checks = { ...fallback };
  for (const [name, script] of Object.entries(selected)) checks[name] = [manager, "run", script];
  Object.assign(checks, cfg.checks);
  if (existsSync("package.json")) {
    const versions = await tools(pkg, manager, version);
    if (!cfg.prepare)
      await dependencies(pkg, manager, join(dir, "installed.json"), [key, ...versions]);
  }
  if (cfg.prepare) {
    const [cmd, ...args] = cfg.prepare;
    await checked(cmd, args);
  }
  return checks;
}
export async function selectProject(path: string) {
  enter(path);
  if (!existsSync("package.json") && !existsSync(".harness.json"))
    throw Error("No project manifest. Inspect the repository root.");
  if (git("status", "--porcelain"))
    console.log("Local edits detected. Delivery will use an isolated copy.");
  else console.log("Checks:", Object.keys(await prepare()).join(", "));
  updateConfig({ project: process.cwd() });
  console.log("Default project:", process.cwd());
}
