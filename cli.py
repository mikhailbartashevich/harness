"""Command line for setup, local delivery and Coder handoff."""

import argparse
import json
import os
import shutil
import subprocess as sp
import sys
import tomllib
from pathlib import Path

import install
import memory
import project
import weekly
from common import CONFIG, DATA, ROOT, Stop, git, issue_id, read_json, save
from pipeline import Delivery
from remote import connect, remote


def doctor():
    for tool in ("git", "gh", "node", "npm", "codex", "claude", "ast-grep", "rg", "tmux", "coder"):
        print(f"{tool:12} {shutil.which(tool) or 'missing'}")
    for args in (["gh", "auth", "status"], ["codex", "login", "status"], ["claude", "auth", "status"]):
        ok = (
            shutil.which(args[0])
            and sp.run(args, check=False, stdout=sp.DEVNULL, stderr=sp.DEVNULL).returncode == 0
        )
        print(f"{args[0]} auth: {'OK' if ok else 'check sign-in'}")
    for key in ("user.name", "user.email"):
        ok = (
            shutil.which("git")
            and sp.run(["git", "config", "--get", key], stdout=sp.DEVNULL, check=False).returncode == 0
        )
        print(f"Git {key}: {'set' if ok else 'missing'}")
    for folder in (Path.home() / ".agents/skills", install.CLAUDE / "skills"):
        print(f"{folder}: {sum(1 for path in folder.glob('*/SKILL.md') if path.is_file())} skills")
    config = install.CODEX / "config.toml"
    if config.exists():
        servers = tomllib.loads(config.read_text()).get("mcp_servers", {})
        for name in install.SERVERS:
            print(f"Codex MCP {name}: {'registered' if name in servers else 'missing'}")
    print("Default project:", read_json(CONFIG).get("project", "current repository"))
    for name in ("review", "coder"):
        print(f"{name}: {'configured' if read_json(CONFIG).get(name) else 'optional, skipped'}")


def configure_review(args):
    config = read_json(CONFIG)
    if args.instructions:
        path = Path(args.instructions).expanduser().resolve(strict=True)
        if not path.is_file() or not path.read_text().strip():
            raise Stop("Select a non-empty review instructions file")
        config["review"] = {"instructions": str(path)}
    elif args.command:
        config["review"] = {"command": args.command}
    else:
        config.pop("review", None)
    save(CONFIG, config)


def main():
    parser = argparse.ArgumentParser(prog="harness")
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("configure", help="Ask Codex to guide setup")
    commands.add_parser("doctor", help="Inspect tools and sign-in state")
    prep = commands.add_parser(
        "prepare", help="Discover tools, install dependencies and remember the project"
    )
    prep.add_argument("path", nargs="?", default=".")
    commands.add_parser("memory", help="Show the bounded context for this repository")
    feedback = commands.add_parser("feedback", help="Record a structured intervention from stdin")
    feedback.add_argument("issue")
    report = commands.add_parser("weekly", help="Preview the last seven days")
    report.add_argument("--due", action="store_true", help=argparse.SUPPRESS)
    review = commands.add_parser("review", help="Select a review package")
    group = review.add_mutually_exclusive_group(required=True)
    group.add_argument("--instructions", metavar="FILE")
    group.add_argument("--command", nargs="+", metavar="ARG")
    group.add_argument("--off", action="store_true")
    coder = commands.add_parser("connect", help="Install into a Coder workspace")
    coder.add_argument("workspace")
    coder.add_argument("repo", help="Absolute path inside the workspace")
    coder.add_argument("--extend", help="Requested runtime for each night job, e.g. 8h")
    commands.add_parser("night", help="Start a detached Coder run").add_argument("issue")
    commands.add_parser("status", help="Read a night log").add_argument("issue")
    run = commands.add_parser("run", help="Implement, open a draft PR and follow CI")
    run.add_argument("issue")
    mode = run.add_mutually_exclusive_group()
    mode.add_argument("--plan", action="store_true", help="Analyze only")
    mode.add_argument("--local", action="store_true", help="Leave a checked patch staged")
    args = parser.parse_args()
    if args.action == "weekly":
        return weekly.report(args.due)
    try:
        weekly.report(due=True)
    except (ValueError, OSError, KeyError) as error:
        print(f"Weekly report unavailable: {error}", file=sys.stderr)
    match args.action:
        case "feedback" | "memory":
            project.enter_project()
            folder = DATA / "memory" / memory.repository()
            if args.action == "memory":
                print(memory.recall(folder) or "No verified lessons yet.")
            else:
                record = memory.feedback(folder, issue_id(args.issue), json.load(sys.stdin))
                print(record["coach"])
        case "configure":
            os.environ.setdefault("HARNESS_START_DIR", str(Path.cwd()))
            os.chdir(ROOT)
            os.execlp(
                "codex",
                "codex",
                "Read SETUP.md. Inspect, install and verify everything you can. Ask only for missing choices or sign-in.",
            )
        case "doctor":
            doctor()
        case "prepare":
            project.enter_project(args.path)
            target = Path.cwd()
            if not (target / "package.json").exists() and not (target / ".harness.json").exists():
                raise Stop("No project manifest. Inspect the repository root and workspace layout.")
            if git("status", "--porcelain"):
                print(
                    "Local edits detected. Dependency installation will run in an isolated copy on delivery."
                )
            else:
                checks = project.prepare(read_json(Path(".harness.json")))
                print("Checks:", ", ".join(checks))
            save(CONFIG, {**read_json(CONFIG), "project": str(target)})
            print(f"Default project: {target}")
        case "review":
            configure_review(args)
        case "connect":
            connect(args.workspace, args.repo, args.extend)
        case "night" | "status":
            remote(args.action, args.issue)
        case "run":
            delivery = Delivery(issue_id(args.issue))
            print(f"Run log: {delivery.logs}", flush=True)
            delivery.run(args.plan, args.local)


if __name__ == "__main__":
    os.umask(0o077)
    try:
        main()
    except (Stop, ValueError, OSError, sp.CalledProcessError) as error:
        sys.exit(f"Stopped: {error}")
