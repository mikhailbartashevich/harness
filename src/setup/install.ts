import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readlinkSync,
  renameSync,
  symlinkSync,
} from "node:fs";
import { userInfo } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { execaSync } from "execa";
import { parse } from "smol-toml";
import { z } from "zod";
import { installRuntime } from "../bundle.js";
import { schedule } from "../insights/scheduler.js";
import { app, data, home, output, probe, readJson, root, text, which } from "../runtime.js";

export const codex = process.env.CODEX_HOME || join(home, ".codex");
export const claude = process.env.CLAUDE_CONFIG_DIR || join(home, ".claude");
export const servers = {
  linear: "https://mcp.linear.app/mcp/readonly",
  figma: "https://mcp.figma.com/mcp",
  github: "https://api.githubcopilot.com/mcp/readonly",
};
const userBin = join(home, ".local/bin");
const run = (file: string, args: string[]) => execaSync(file, args, { stdio: "inherit" });
function hasPluginPython() {
  const check = probe(process.env.TE_PYTHON || "python3", ["--version"]);
  const version = (check.stdout || check.stderr || "").match(/Python 3\.(\d+)/);
  return !check.failed && version && Number(version[1]) >= 10;
}
function prerequisites(worker: boolean) {
  mkdirSync(userBin, { recursive: true });
  const mac = process.platform === "darwin";
  const missing = ["git", "gh", "tmux", "curl", "tar"].filter((name) => !which(name));
  if (!which("rg")) missing.push("ripgrep");
  if (!hasPluginPython()) missing.push(mac ? "python" : "python3");
  if (missing.length) {
    if (mac) {
      if (!which("brew")) {
        const script = output("curl", [
          "-fsSL",
          "https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh",
        ]);
        run("bash", ["-c", script]);
      }
      run("brew", ["install", ...missing]);
    } else {
      const apt = (args: string[]) =>
        process.getuid?.() === 0 ? run("apt-get", args) : run("sudo", ["apt-get", ...args]);
      apt(["update"]);
      apt(["install", "-y", ...missing]);
    }
  }
  if (!hasPluginPython()) throw Error("TokenEconomizer requires Python 3.10+ for its hooks.");
  for (const [name, pkg] of Object.entries({
    codex: "@openai/codex",
    claude: "@anthropic-ai/claude-code",
    "ast-grep": "@ast-grep/cli",
  })) {
    if (!which(name)) run("npm", ["install", "--prefix", join(home, ".local"), "-g", pkg]);
  }
  if (!worker && !which("coder")) {
    const script = output("curl", [
      "--proto",
      "=https",
      "-fsSL",
      "--retry",
      "3",
      "https://coder.com/install.sh",
    ]);
    execaSync("bash", ["-s", "--", "--method=standalone", `--prefix=${join(home, ".local")}`], {
      input: script,
      stdout: "inherit",
      stderr: "inherit",
    });
  }
}
function source(repo: string, sha: string) {
  const dir = join(data, "sources", repo, sha);
  const git = (...args: string[]) => output("git", args, dir);
  if (!existsSync(join(dir, ".git"))) {
    mkdirSync(dir, { recursive: true });
    git("init", "-q");
  }
  if (probe("git", ["rev-parse", "--verify", "--quiet", "HEAD"], dir).failed) {
    git("fetch", "--depth=1", `https://github.com/${repo}.git`, sha);
    git("checkout", "-q", "--detach", sha);
  }
  if (git("rev-parse", "HEAD") !== sha || git("status", "--porcelain"))
    throw Error(`Unexpected checkout. Inspect ${dir}`);
  return dir;
}
export function installPath() {
  const shell = basename(process.env.SHELL || "sh");
  let line =
    'case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) export PATH="$HOME/.local/bin:$PATH" ;; esac';
  let files = [join(home, ".profile")];
  if (shell === "zsh") files = [join(process.env.ZDOTDIR || home, ".zshrc")];
  if (shell === "bash")
    files = [
      join(home, ".bashrc"),
      [".bash_profile", ".bash_login"].map((n) => join(home, n)).find((p) => existsSync(p)) ??
        files[0],
    ];
  if (shell === "fish") {
    files = [
      join(process.env.XDG_CONFIG_HOME || join(home, ".config"), "fish/conf.d/harness.fish"),
    ];
    line = 'fish_add_path "$HOME/.local/bin"';
  }
  for (const path of files) {
    if (existsSync(path) && text(path).includes(line)) continue;
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, `\n# Harness CLI\n${line}\n`);
    console.log(`Configured ${path}`);
  }
}
export function link(src: string, dest: string, legacy: string[] = []) {
  mkdirSync(dirname(dest), { recursive: true });
  const existing = lstatSync(dest, { throwIfNoEntry: false });
  if (existing) {
    const current = existing.isSymbolicLink() ? resolve(dirname(dest), readlinkSync(dest)) : "";
    if (current === src) return;
    if (!legacy.includes(current))
      throw Error(`Existing path preserved. Resolve conflict at ${dest}`);
  }
  const tmp = `${dest}.tmp-${process.pid}`;
  symlinkSync(src, tmp);
  renameSync(tmp, dest);
}
function skills(sources: Record<string, string>) {
  const matt = sources["mattpocock/skills"];
  const paths = z
    .object({ skills: z.array(z.string()) })
    .parse(readJson(join(matt, ".claude-plugin/plugin.json"))).skills;
  const dirs = [
    ...paths.map((p) => join(matt, p)),
    join(sources["DietrichGebert/ponytail"], "skills/ponytail"),
    join(app, "skills/linear-to-pr"),
    join(app, "skills/delivery-feedback"),
  ];
  for (const dir of dirs) {
    if (!existsSync(join(dir, "SKILL.md"))) throw Error(`Missing skill ${dir}`);
    for (const base of [join(home, ".agents"), claude])
      link(
        dir,
        join(base, "skills", basename(dir)),
        dir.startsWith(`${app}/`) ? [join(root, relative(app, dir))] : [],
      );
  }
  console.log(`${dirs.length} skills per agent`);
}
const market = z.object({
  name: z.string(),
  root: z.string().optional(),
  installLocation: z.string().optional(),
});
function plugin(path: string) {
  const config = join(codex, "config.toml");
  const name = "tokeneconomizer",
    plugin = `${name}@${name}`;
  for (const cli of ["codex", "claude"]) {
    const command = (...args: string[]) => output(cli, ["plugin", ...args], root);
    const listing = JSON.parse(command("marketplace", "list", "--json"));
    const old = z
      .array(market)
      .parse(cli === "codex" ? listing.marketplaces : listing)
      .find((m) => m.name === name);
    if (!old) command("marketplace", "add", path);
    else if ((old.root ?? old.installLocation) !== path)
      throw Error(`Existing ${cli} marketplace has a different source`);
    const installed =
      cli === "codex"
        ? existsSync(config) && Object.hasOwn(Object(parse(text(config)).plugins), plugin)
        : z
            .array(z.object({ id: z.string() }))
            .parse(JSON.parse(command("list", "--json")))
            .some((p) => p.id === plugin);
    if (!installed) command(cli === "codex" ? "add" : "install", plugin);
  }
}
export function installMcp() {
  mkdirSync(codex, { recursive: true });
  const config = join(codex, "config.toml");
  const original = existsSync(config) ? text(config) : "";
  const existing = Object(parse(original).mcp_servers);
  let added = "";
  for (const [name, url] of Object.entries(servers)) {
    if (!Object.hasOwn(existing, name)) added += `\n[mcp_servers.${name}]\nurl = "${url}"\n`;
    else if (Reflect.get(Object(existing), name)?.url !== url)
      console.log(`Preserved custom Codex MCP server ${name}`);
  }
  if (added) {
    parse(original + added);
    appendFileSync(config, added);
  }
  for (const [name, url] of Object.entries(servers)) {
    const current = probe("claude", ["mcp", "get", name], root);
    if (current.failed)
      output("claude", ["mcp", "add", "--scope", "user", "--transport", "http", name, url], root);
    else if (!current.stdout.includes(url))
      console.log(`Preserved custom Claude MCP server ${name}`);
  }
}
export function install(worker: boolean) {
  prerequisites(worker);
  const pins = z
    .record(z.string().regex(/^[\w-]+\/[\w-]+$/), z.string().regex(/^[a-f0-9]{40}$/))
    .parse(readJson(join(root, "config/sources.json")));
  const sources = Object.fromEntries(
    Object.entries(pins).map(([repo, sha]) => [repo, source(repo, sha)]),
  );
  installRuntime(app);
  skills(sources);
  plugin(sources["microsoft/TokenEconomizer"]);
  installMcp();
  link(join(app, "dist/harness.mjs"), join(userBin, "harness"), [
    join(app, "harness"),
    join(root, "harness"),
  ]);
  installPath();
  if (home === userInfo().homedir)
    console.log(schedule() ? "Weekly review: Monday 09:00" : "Weekly review: on next CLI use");
  console.log("Installed. OAuth and hook approval are separate.");
}
