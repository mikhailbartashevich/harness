"""Command line for setup, local delivery and Coder handoff."""

import argparse
import os
import shutil
import subprocess as sp
import sys
from pathlib import Path

from common import CONFIG, ROOT, Stop, issue_id, read_json, save
from pipeline import Delivery
from remote import connect, remote


def doctor():
    for tool in ("git", "gh", "node", "codex", "claude", "ast-grep", "rg", "tmux", "coder"):
        print(f"{tool:12} {shutil.which(tool) or 'missing'}")
    for args in (["gh", "auth", "status"], ["codex", "login", "status"], ["claude", "auth", "status"]):
        ok = sp.run(args, check=False, stdout=sp.DEVNULL, stderr=sp.DEVNULL).returncode == 0
        print(f"{args[0]} auth: {'OK' if ok else 'check sign-in'}")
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
    match args.action:
        case "configure":
            os.chdir(ROOT)
            os.execlp(
                "codex",
                "codex",
                "Read SETUP.md. Guide me through this setup now. Ask the questions in that file.",
            )
        case "doctor":
            doctor()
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
