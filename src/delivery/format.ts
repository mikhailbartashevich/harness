import { existsSync, lstatSync } from "node:fs";
import { checked, git, readJson } from "../runtime.js";
import { manifest } from "../setup/toolchain.js";

const binary = "./node_modules/.bin/oxfmt";
export function usesOxfmt() {
  const pkg = manifest.parse(readJson("package.json"));
  return Boolean((pkg.dependencies?.oxfmt || pkg.devDependencies?.oxfmt) && existsSync(binary));
}

// Keep formatter changes in the exact patch that will be checked and committed.
export async function formatPatch() {
  const files = git("diff", "--cached", "--name-only", "-z", "--diff-filter=ACMR")
    .split("\0")
    .filter((name) => /\.[cm]?[jt]sx?$/.test(name) && lstatSync(name).isFile());
  for (let i = 0; i < files.length; i += 100) {
    await checked(binary, ["--write", "--", ...files.slice(i, i + 100)]);
  }
}
