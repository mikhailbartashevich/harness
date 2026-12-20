import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse } from "smol-toml";
import { config, home, probe, text, which } from "../runtime.js";
import { claude, codex, servers } from "./install.js";

function section(title: string, rows: Record<string, string | number>) {
  console.log(title);
  for (const [name, value] of Object.entries(rows)) console.log(`  ${name.padEnd(16)}`, value);
  console.log();
}
function count(base: string) {
  const folder = join(base, "skills");
  if (!existsSync(folder)) return 0;
  return readdirSync(folder).filter((name) => existsSync(join(folder, name, "SKILL.md"))).length;
}
export function doctor() {
  const tools = ["git", "gh", "node", "npm", "codex", "claude", "ast-grep", "rg", "tmux", "coder"];
  section("Tools", Object.fromEntries(tools.map((tool) => [tool, which(tool) ?? "missing"])));
  const accounts: Record<string, string> = {};
  for (const tool of ["gh", "codex", "claude"]) {
    accounts[tool] = probe(tool, [tool === "codex" ? "login" : "auth", "status"]).failed
      ? "check sign-in"
      : "signed in";
  }
  for (const key of ["user.name", "user.email"])
    accounts[`git ${key}`] = probe("git", ["config", "--get", key]).failed ? "missing" : "set";
  section("Accounts", accounts);
  section("Skills", { Codex: count(join(home, ".agents")), "Claude Code": count(claude) });
  const file = join(codex, "config.toml");
  const registered = existsSync(file) ? Object(parse(text(file)).mcp_servers) : {};
  section(
    "Codex MCP",
    Object.fromEntries(
      Object.keys(servers).map((name) => [
        name,
        Object.hasOwn(registered, name) ? "registered" : "missing",
      ]),
    ),
  );
  const cfg = config();
  const state = (value: unknown) => (value ? "configured" : "optional, skipped");
  section("Delivery", {
    Project: cfg.project ?? "current repository",
    Review: state(cfg.review),
    Coder: state(cfg.coder),
  });
}
