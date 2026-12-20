"""Install immutable skill sources. Keep existing user settings and unmanaged skills."""

import json
import os
import subprocess as sp
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent
HOME = Path.home()
DATA = HOME / ".local/share/harness"
CODEX = Path(os.environ.get("CODEX_HOME", HOME / ".codex"))
CLAUDE = Path(os.environ.get("CLAUDE_CONFIG_DIR", HOME / ".claude"))
SERVERS = {
    "linear": "https://mcp.linear.app/mcp/readonly",
    "figma": "https://mcp.figma.com/mcp",
    "github": "https://api.githubcopilot.com/mcp/readonly",
}


def run(*args, cwd=ROOT):
    return sp.check_output(args, cwd=cwd, text=True).strip()


def source(repo, sha):
    folder = DATA / "sources" / repo / sha
    if not (folder / ".git").exists():
        folder.mkdir(parents=True, exist_ok=True)
        run("git", "init", "-q", cwd=folder)
    if sp.run(
        ["git", "rev-parse", "--verify", "--quiet", "HEAD"], check=False, cwd=folder, stdout=sp.DEVNULL
    ).returncode:
        run("git", "fetch", "--depth=1", f"https://github.com/{repo}.git", sha, cwd=folder)
        run("git", "checkout", "-q", "--detach", sha, cwd=folder)
    if run("git", "rev-parse", "HEAD", cwd=folder) != sha or run(
        "git", "status", "--porcelain", cwd=folder
    ):
        raise SystemExit(f"Unexpected checkout. Inspect {folder}")
    return folder


def link(src, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_symlink() and dest.resolve() == src:
        return
    if dest.exists() or dest.is_symlink():
        raise SystemExit(f"Existing path preserved. Resolve conflict at {dest}")
    dest.symlink_to(src)


def install_skills(sources):
    matt = sources["mattpocock/skills"]
    # Use the upstream release list. It excludes experimental skills.
    paths = json.loads((matt / ".claude-plugin/plugin.json").read_text())["skills"]
    skills = [matt / p for p in paths]
    skills += [sources["DietrichGebert/ponytail"] / "skills/ponytail", ROOT / "skills/linear-to-pr"]
    for skill in skills:
        if not (skill / "SKILL.md").is_file():
            raise SystemExit(f"Missing skill {skill}")
        for folder in HOME / ".agents/skills", CLAUDE / "skills":
            link(skill, folder / skill.name)
    print(f"{len(skills)} skills per agent")


def install_plugin(path):
    name = "tokeneconomizer"
    plugin = f"{name}@{name}"
    for cli, verb in (("codex", "add"), ("claude", "install")):
        listing = json.loads(run(cli, "plugin", "marketplace", "list", "--json"))
        markets = listing["marketplaces"] if cli == "codex" else listing
        old = next((m for m in markets if m["name"] == name), None)
        if not old:
            run(cli, "plugin", "marketplace", "add", path)
        elif old.get("root", old.get("installLocation")) != str(path):
            raise SystemExit(f"Existing {cli} marketplace {name} has a different source")
        if cli == "codex":
            config = tomllib.loads((CODEX / "config.toml").read_text())
            installed = plugin in config.get("plugins", {})
        else:
            installed = any(p["id"] == plugin for p in json.loads(run(cli, "plugin", "list", "--json")))
        if not installed:
            run(cli, "plugin", verb, plugin)


def install_mcp():
    # The Codex add command can start OAuth immediately, including on headless hosts.
    CODEX.mkdir(parents=True, exist_ok=True)
    config = CODEX / "config.toml"
    original = config.read_text() if config.exists() else ""
    existing = tomllib.loads(original).get("mcp_servers", {})
    updated = original
    for name, url in SERVERS.items():
        if name not in existing:
            updated += f'\n[mcp_servers.{name}]\nurl = "{url}"\n'
        elif existing[name].get("url") != url:
            print(f"Preserved custom Codex MCP server {name}")
    if updated != original:
        tomllib.loads(updated)
        with config.open("a") as out:
            out.write(updated[len(original) :])
    for name, url in SERVERS.items():
        result = sp.run(["claude", "mcp", "get", name], check=False, text=True, capture_output=True)
        if result.returncode:
            run("claude", "mcp", "add", "--scope", "user", "--transport", "http", name, url)
        elif url not in result.stdout:
            print(f"Preserved custom Claude MCP server {name}")


if __name__ == "__main__":
    os.umask(0o077)
    pins = json.loads((ROOT / "sources.json").read_text())
    sources = {repo: source(repo, sha) for repo, sha in pins.items()}
    install_skills(sources)
    install_plugin(sources["microsoft/TokenEconomizer"])
    install_mcp()
    link(ROOT / "harness", HOME / ".local/bin/harness")
    print("Installed. OAuth and hook approval are separate.")
