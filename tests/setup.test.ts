import { existsSync, readlinkSync, symlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { execaSync } from "execa";
import { parse } from "smol-toml";
import { expect, it, vi } from "vitest";
import { archive, files, installRuntime } from "../src/bundle.js";
import { git, output, probe, root, save, text, write } from "../src/runtime.js";
import { cli, sandbox, shim } from "./sandbox.js";

sandbox();
it("ships only the portable runtime, pins and agent instructions", () => {
  const bundle = archive();
  const tar = (args: string[]) => execaSync("tar", args, { input: bundle }).stdout;
  expect(tar(["-tzf", "-"]).split("\n").sort()).toEqual([...files].sort());
  tar(["-xzf", "-"]);
  expect(output(resolve("dist/harness.mjs"), ["--help"], "..")).toContain("weekly");
  expect(existsSync("src")).toBe(false);
  expect(existsSync("node_modules")).toBe(false);
  for (const sha of Object.values(JSON.parse(text("config/sources.json"))))
    expect(sha).toMatch(/^[a-f0-9]{40}$/);
  for (const doc of [
    "docs/setup.md",
    "docs/review.md",
    "skills/linear-to-pr/SKILL.md",
    "skills/delivery-feedback/SKILL.md",
  ])
    expect(text(doc).trim()).toBeTruthy();
});
it("upgrades an old Linux Node only once", () => {
  write("setup.sh", text(join(root, "setup.sh")).replace("/opt/homebrew/bin:/usr/local/bin:", ""));
  shim("uname", "echo Linux");
  shim("node", "exit 1");
  shim(
    "npm",
    `echo "$@" >> "$HOME/installs"
printf '#!/bin/sh\\nexit 0\\n' > "$HOME/.local/bin/node"
chmod +x "$HOME/.local/bin/node"`,
  );
  for (let i = 0; i < 2; i++) output("bash", ["setup.sh", "--workspace"]);
  expect(text("../installs").trim().split("\n")).toHaveLength(1);
  expect(text("../installs")).toContain("node@26");
});
it("dry run and invalid modes leave no installation", () => {
  const script = join(root, "setup.sh");
  expect(output(script, ["--dry-run"])).toContain("No changes");
  expect(probe(script, ["--unknown"]).exitCode).toBe(2);
  expect(existsSync("../.local")).toBe(false);
});
it.each([
  ["zsh", ".zshrc"],
  ["bash", ".bashrc"],
  ["fish", ".config/fish/conf.d/harness.fish"],
  ["sh", ".profile"],
])("sets PATH once for %s", async (shell, path) => {
  vi.stubEnv("SHELL", `/bin/${shell}`);
  vi.stubEnv("XDG_CONFIG_HOME", resolve("../.config"));
  const { installPath } = await import("../src/setup/install.js");
  installPath();
  installPath();
  expect(text(`../${path}`).match(/# Harness CLI/g)).toHaveLength(1);
});
it("preserves custom MCP definitions when setup runs twice", async () => {
  shim("claude", "echo configured");
  const path = "../.codex/config.toml";
  const custom = '[mcp_servers.linear]\nurl = "https://example.org/private"\n';
  write(path, custom);
  const { installMcp, servers } = await import("../src/setup/install.js");
  installMcp();
  const first = text(path);
  installMcp();
  expect(text(path)).toBe(first);
  expect(first.startsWith(custom)).toBe(true);
  expect(Object.keys(Object(parse(first).mcp_servers))).toEqual(Object.keys(servers));
});
it("preserves malformed TOML on failure", async () => {
  write("../.codex/config.toml", "[broken");
  const { installMcp } = await import("../src/setup/install.js");
  expect(installMcp).toThrow();
  expect(text("../.codex/config.toml")).toBe("[broken");
});
it("upgrades a known launcher but preserves unrelated files and links", async () => {
  const { link } = await import("../src/setup/install.js");
  write("mine", "saved");
  expect(() => link(cli, "mine")).toThrow("preserved");
  symlinkSync(resolve("mine"), "link");
  expect(() => link(cli, "link")).toThrow("preserved");
  link(cli, "link", [resolve("mine")]);
  expect(readlinkSync("link")).toBe(cli);
  expect(text("mine")).toBe("saved");
});
it("quotes remote paths, refuses invalid targets and never ships credentials", () => {
  shim("coder", 'echo "$@" >> "$HOME/ssh"; cat > "$HOME/input"');
  expect(probe(cli, ["connect", "--", "-invalid", "/repo"]).failed).toBe(true);
  expect(probe(cli, ["connect", "worker", "relative"]).failed).toBe(true);
  expect(existsSync("../ssh")).toBe(false);
  output(cli, ["connect", "worker", "/work/O'Brian app", "--extend", "8h"]);
  expect(text("../ssh")).toContain("O'\\''Brian app");
  expect(output("tar", ["-tzf", "../input"]).split("\n").sort()).toEqual([...files].sort());
  output(cli, ["night", "ENG-19"]);
  output(cli, ["status", "ENG-19"]);
  expect(text("../ssh")).toContain("schedule extend worker 8h");
  expect(text("../ssh")).toContain("tmux new-session");
  expect(text("../ssh")).toContain("tail -n 25");
});
it("recovers from an interrupted source fetch and installs twice without internet", () => {
  const mirror = resolve("../mirror");
  const pins: Record<string, string> = {};
  for (const [repo, path] of Object.entries({
    "mattpocock/skills": "skills/demo",
    "DietrichGebert/ponytail": "skills/ponytail",
    "microsoft/TokenEconomizer": "plugin",
  })) {
    const dir = join(mirror, `${repo}.git`);
    git("init", "-q", dir);
    write(join(dir, path, "SKILL.md"), "test");
    save(join(dir, ".claude-plugin/plugin.json"), { skills: [path] });
    git("-C", dir, "add", ".");
    git("-C", dir, "commit", "-qm", "test");
    pins[repo] = git("-C", dir, "rev-parse", "HEAD");
  }
  installRuntime(process.cwd());
  save("config/sources.json", pins);
  for (const name of ["gh", "rg", "tmux", "ast-grep", "coder", "brew", "apt-get", "sudo", "curl"])
    shim(name, "exit 1");
  shim("python3", "echo Python 3.12.0");
  shim(
    "codex",
    'if [ "$2" = marketplace ] && [ "$3" = list ]; then echo \'{"marketplaces":[]}\'; fi',
  );
  shim("claude", 'if [ "$2" = marketplace ] || [ "$2" = list ]; then echo "[]"; fi');
  vi.stubEnv("GIT_ALLOW_PROTOCOL", "file");
  vi.stubEnv("GIT_CONFIG_COUNT", "1");
  vi.stubEnv("GIT_CONFIG_KEY_0", `url.file://${mirror}/.insteadOf`);
  vi.stubEnv("GIT_CONFIG_VALUE_0", "https://github.com/");
  const entry = resolve("dist/harness.mjs");
  vi.stubEnv("GIT_ALLOW_PROTOCOL", "https-disabled");
  expect(probe(entry, ["install", "workspace"]).failed).toBe(true);
  expect(existsSync("../.local/bin/harness")).toBe(false);
  vi.stubEnv("GIT_ALLOW_PROTOCOL", "file");
  for (let i = 0; i < 2; i++)
    expect(output(entry, ["install", "workspace"])).toContain("4 skills per agent");
  expect(output(resolve("../.local/bin/harness"), ["--help"], "..")).toContain("weekly");
  expect(existsSync("../.claude/skills/demo/SKILL.md")).toBe(true);
  expect(existsSync("../.agents/skills/ponytail/SKILL.md")).toBe(true);
  expect(text("../.zshrc").match(/# Harness CLI/g)).toHaveLength(1);
}, 30000);
