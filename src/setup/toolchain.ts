import { appendFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { checked, data, git, job, probe, readJson, save, text, which } from "../runtime.js";

import type { managers } from "./selection.js";
export type Manager = (typeof managers)[number];
export const locks: Record<Manager, string[]> = {
  npm: ["npm-shrinkwrap.json", "package-lock.json"],
  pnpm: ["pnpm-lock.yaml"],
  yarn: ["yarn.lock"],
  bun: ["bun.lock", "bun.lockb"],
};
export const manifest = z.object({
  packageManager: z.string().optional(),
  volta: z.object({ node: z.string().optional() }).optional(),
  engines: z.object({ node: z.string().optional() }).optional(),
  scripts: z.record(z.string(), z.string()).default({}),
  dependencies: z.record(z.string(), z.string()).optional(),
  devDependencies: z.record(z.string(), z.string()).optional(),
  workspaces: z.unknown().optional(),
});
export type Manifest = z.infer<typeof manifest>;
export function nodePin(pkg: Manifest) {
  let pin = pkg.volta?.node;
  const source = [".nvmrc", ".node-version"].find((path) => existsSync(path));
  if (source) pin = text(source).split("#")[0].trim();
  if (!pin && existsSync(".tool-versions"))
    pin = text(".tool-versions").match(/^nodejs\s+(\S+)/m)?.[1];
  if (!pin && /^v?\d+(?:\.\d+){0,2}(?:\.x)?$/.test(pkg.engines?.node ?? ""))
    pin = pkg.engines?.node?.replace(/\.x$/, "");
  return pin?.match(/^v?\d/) ? pin.replace(/^v/, "") : "";
}
async function ensure(name: Manager | "node", version = "") {
  if (version && !/^\d+(?:\.\d+){0,2}(?:-[a-zA-Z0-9.-]+)?$/.test(version))
    throw Error(`Unsupported version for ${name}`);
  const matches = (value: string) => !version || `${value}.`.startsWith(`${version}.`);
  if (which(name)) {
    const current = await job(name, ["--version"]);
    const found = current.stdout.trim().replace(/^v/, "");
    if (!current.failed && matches(found)) return found;
  }
  const prefix = join(data, "tools", name, version || "default");
  const binary = join(prefix, "bin", name);
  if (!existsSync(binary)) {
    const pkg =
      name === "yarn" && version && version.split(".")[0] !== "1" ? "@yarnpkg/cli-dist" : name;
    const spec = version ? `${pkg}@${version}` : pkg;
    console.log(`Installing ${spec} for Harness.`);
    await checked(
      "npm",
      ["install", "--global", "--prefix", prefix, "--no-audit", "--no-fund", spec],
      "",
      600,
    );
  }
  process.env.PATH = `${dirname(binary)}:${process.env.PATH}`;
  const installed = (await checked(binary, ["--version"])).replace(/^v/, "");
  if (!matches(installed)) throw Error(`Expected ${name} ${version}, found ${installed}`);
  return installed;
}
export async function tools(pkg: Manifest, manager: Manager, version: string) {
  const node = await ensure("node", nodePin(pkg));
  const modern =
    manager === "yarn" &&
    (existsSync(".yarnrc.yml") ||
      (existsSync("yarn.lock") && text("yarn.lock").slice(0, 1000).includes("__metadata:")));
  const found = await ensure(manager, version || (manager === "yarn" ? (modern ? "4" : "1") : ""));
  console.log(`Node ${node}, ${manager} ${found}`);
  return [node, manager, found];
}
export function installArgs(manager: Manager, locked: boolean, version: string) {
  switch (manager) {
    case "npm":
      return locked ? ["ci"] : ["install", "--no-package-lock"];
    case "yarn":
      return [
        "install",
        version.startsWith("1.") ? (locked ? "--frozen-lockfile" : "--no-lockfile") : "--immutable",
      ];
    default:
      return [
        "install",
        locked ? "--frozen-lockfile" : manager === "pnpm" ? "--lockfile=false" : "--no-save",
      ];
  }
}
export async function dependencies(
  pkg: Manifest,
  manager: Manager,
  stamp: string,
  identity: string[],
) {
  const locked = locks[manager].some((file) => existsSync(file));
  if (!locked && !pkg.dependencies && !pkg.devDependencies && !pkg.workspaces) return;
  const previous = z
    .object({ identity: z.array(z.string()).optional() })
    .parse(readJson(stamp)).identity;
  const pnp = existsSync(".pnp.cjs");
  if (
    (pnp || existsSync("node_modules")) &&
    (!previous || JSON.stringify(previous) === JSON.stringify(identity))
  ) {
    const ready =
      manager === "npm"
        ? !(await job("npm", ["ls", "--depth=0"])).failed
        : previous && (pnp || readdirSync("node_modules").length);
    if (ready) {
      save(stamp, { identity });
      return;
    }
  }
  if (probe("git", ["check-ignore", "-q", "node_modules/"]).failed) {
    const path = git("rev-parse", "--git-path", "info/exclude");
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, "\nnode_modules/\n");
  }
  console.log(`Preparing dependencies with ${manager}.`);
  await checked(manager, installArgs(manager, locked, identity.at(-1) ?? ""));
  save(stamp, { identity });
}
