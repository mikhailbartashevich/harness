"""Install immutable skill sources. Keep existing user settings and unmanaged skills."""

import json
import os
import pwd
import shutil
import subprocess as sp
import tomllib
from pathlib import Path

from harness.bundle import FILES
from harness.insights.scheduler import schedule
from harness.runtime import DATA, ROOT

HOME = Path.home()
APP = DATA / "app"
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


def install_runtime():
    if ROOT == APP:
        return
    for name in FILES:
        target = APP / name
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_name(f".{target.name}.{os.getpid()}")
        shutil.copy2(ROOT / name, tmp)
        tmp.replace(target)


def install_path():
    """Make the launcher available to future shells. Never source user profiles."""
    shell = Path(os.environ.get("SHELL", "sh")).name
    line = 'case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) export PATH="$HOME/.local/bin:$PATH" ;; esac'
    if shell == "fish":
        profiles = [Path(os.environ.get("XDG_CONFIG_HOME", HOME / ".config")) / "fish/conf.d/harness.fish"]
        line = 'fish_add_path "$HOME/.local/bin"'
    elif shell == "zsh":
        profiles = [Path(os.environ.get("ZDOTDIR") or HOME) / ".zshrc"]
    elif shell == "bash":
        login = next(
            (HOME / f for f in (".bash_profile", ".bash_login") if (HOME / f).exists()), HOME / ".profile"
        )
        profiles = [HOME / ".bashrc", login]
    else:
        profiles = [HOME / ".profile"]
    for profile in profiles:
        if profile.exists() and line in profile.read_text():
            continue
        profile.parent.mkdir(parents=True, exist_ok=True)
        with profile.open("a") as out:
            out.write(f"\n# Harness CLI\n{line}\n")
        print(f"Configured {profile}")


def link(src, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_symlink() and dest.resolve() == src:
        return
    if dest.is_symlink() and src.is_relative_to(APP) and dest.resolve() == ROOT / src.relative_to(APP):
        dest.unlink()  # Upgrade the original checkout-based installation.
    if dest.exists() or dest.is_symlink():
        raise SystemExit(f"Existing path preserved. Resolve conflict at {dest}")
    dest.symlink_to(src)


def install_skills(sources):
    matt = sources["mattpocock/skills"]
    # Use the upstream release list. It excludes experimental skills.
    paths = json.loads((matt / ".claude-plugin/plugin.json").read_text())["skills"]
    skills = [matt / p for p in paths]
    skills += [
        sources["DietrichGebert/ponytail"] / "skills/ponytail",
        APP / "skills/linear-to-pr",
        APP / "skills/delivery-feedback",
    ]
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
    pins = json.loads((ROOT / "config/sources.json").read_text())
    sources = {repo: source(repo, sha) for repo, sha in pins.items()}
    install_runtime()
    install_skills(sources)
    install_plugin(sources["microsoft/TokenEconomizer"])
    install_mcp()
    link(APP / "harness", HOME / ".local/bin/harness")
    install_path()
    if HOME.resolve() == Path(pwd.getpwuid(os.getuid()).pw_dir).resolve():
        scheduled = schedule(HOME)
        print("Weekly review: Monday 09:00" if scheduled else "Weekly review: on next CLI use")
    print("Installed. OAuth and hook approval are separate.")
