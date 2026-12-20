"""Deploy only the harness code. Authentication stays on each host."""

import re
import shlex
import subprocess as sp
from pathlib import Path

from harness.bundle import archive
from harness.runtime import CONFIG, Stop, issue_id, read_json, save


def ssh(target, command, data=None):
    sp.run(["coder", "ssh", "--tty=false", target["workspace"], command], input=data, check=True)


def connect(workspace, repo, extend):
    if not re.fullmatch(r"[a-zA-Z0-9][\w.-]*(?:/[a-zA-Z0-9][\w.-]*)?", workspace):
        raise Stop("Invalid Coder workspace")
    if not Path(repo).is_absolute() or "\n" in repo:
        raise Stop("Use an absolute repository path inside the workspace")
    if extend and not re.fullmatch(r"[1-9]\d*[hm]", extend):
        raise Stop("Use a duration such as 8h")
    target = {"workspace": workspace, "repo": repo, "extend": extend}
    ssh(
        target,
        f"""set -eu
cd {shlex.quote(repo)}
git rev-parse --show-toplevel
mkdir -p "$HOME/.local/share/harness/app"
cd "$HOME/.local/share/harness/app"
tar -xzf -
bash setup.sh --workspace
cd {shlex.quote(repo)}
"$HOME/.local/bin/harness" prepare .""",
        archive(),
    )
    save(CONFIG, {**read_json(CONFIG), "coder": target})
    print(f"Installed. Sign in separately inside {workspace}. Run ~/.local/bin/harness configure there.")


def remote(action, ticket):
    target = read_json(CONFIG).get("coder")
    if not target:
        raise Stop("Coder is not configured. Run harness configure.")
    issue = issue_id(ticket)
    session = f"harness-{issue}"
    log = f'"$HOME/.local/share/harness/{issue}.log"'
    if action == "status":
        ssh(target, f"tmux has-session -t ={session} 2>/dev/null && echo Running; tail -n 25 {log}")
        return
    repo = shlex.quote(target["repo"])
    ssh(target, f"cd {repo} && test -x ~/.local/bin/harness && command -v tmux && git status --short")
    if target.get("extend"):
        sp.run(["coder", "schedule", "extend", target["workspace"], target["extend"]], check=True)
    job = f'umask 077; "$HOME/.local/bin/harness" run {issue} >{log} 2>&1; echo "Exit $?" >>{log}'
    ssh(target, f"tmux new-session -d -s {session} -c {repo} {shlex.quote(job)}")
    print(f"Dispatched {issue} to {target['workspace']}. Run harness status {issue}.")
