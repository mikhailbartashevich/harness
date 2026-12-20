"""Inspect local dependencies and account state without printing credentials."""

import shutil
import subprocess as sp
import tomllib
from pathlib import Path

from harness.runtime import CONFIG, read_json
from harness.setup import install

TOOLS = ("git", "gh", "node", "npm", "codex", "claude", "ast-grep", "rg", "tmux", "coder")


def available(*args):
    if not shutil.which(args[0]):
        return False
    result = sp.run(args, check=False, stdout=sp.DEVNULL, stderr=sp.DEVNULL)
    return result.returncode == 0


def section(label, rows):
    print(label)
    for name, value in rows:
        print(f"  {name:<16} {value}")
    print()


def doctor():
    section("Tools", ((tool, shutil.which(tool) or "missing") for tool in TOOLS))

    accounts = []
    for tool, command in (("gh", "auth"), ("codex", "login"), ("claude", "auth")):
        signed_in = available(tool, command, "status")
        accounts.append((tool, "signed in" if signed_in else "check sign-in"))
    for key in ("user.name", "user.email"):
        configured = available("git", "config", "--get", key)
        accounts.append((f"git {key}", "set" if configured else "missing"))
    section("Accounts", accounts)

    skills = (("Codex", Path.home() / ".agents/skills"), ("Claude Code", install.CLAUDE / "skills"))
    section(
        "Skills", ((agent, sum(p.is_file() for p in path.glob("*/SKILL.md"))) for agent, path in skills)
    )

    config = install.CODEX / "config.toml"
    servers = tomllib.loads(config.read_text()).get("mcp_servers", {}) if config.exists() else {}
    section(
        "Codex MCP", ((name, "registered" if name in servers else "missing") for name in install.SERVERS)
    )

    settings = read_json(CONFIG)
    choices = [("Project", settings.get("project", "current repository"))]
    for name in ("review", "coder"):
        choices.append((name.title(), "configured" if settings.get(name) else "optional, skipped"))
    section("Delivery", choices)
