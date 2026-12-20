import { lstatSync } from "node:fs";
import { join } from "node:path";
import { execaSync } from "execa";
import { root, text, write } from "./runtime.js";

export const files = [
  "setup.sh",
  "dist/harness.mjs",
  "config/sources.json",
  "docs/setup.md",
  "docs/review.md",
  "skills/linear-to-pr/SKILL.md",
  "skills/delivery-feedback/SKILL.md",
];
function validate() {
  for (const file of files)
    if (!lstatSync(join(root, file)).isFile()) throw Error(`Expected regular file ${file}`);
}
export function installRuntime(destination: string) {
  validate();
  if (destination === root) return;
  for (const file of files)
    write(
      join(destination, file),
      text(join(root, file)),
      file.endsWith(".md") || file.endsWith(".json") ? 0o600 : 0o700,
    );
}
export function archive() {
  validate();
  const owner =
    process.platform === "darwin"
      ? ["--uid", "0", "--gid", "0", "--uname", "root", "--gname", "root"]
      : ["--owner=0", "--group=0", "--numeric-owner"];
  return execaSync("tar", ["--format=ustar", ...owner, "-czf", "-", ...files], {
    cwd: root,
    encoding: "buffer",
    env: { COPYFILE_DISABLE: "1" },
  }).stdout;
}
