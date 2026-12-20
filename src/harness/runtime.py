"""Small process and state helpers. Never run model-generated shell strings."""

import json
import os
import re
import signal
import subprocess as sp
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = Path.home() / ".local/share/harness"
CONFIG = Path.home() / ".config/harness/config.json"


class Stop(Exception):
    pass


def issue_id(value):
    match = re.fullmatch(
        r"(?:https://linear\.app/[\w-]+/issue/)?([A-Za-z][A-Za-z0-9_]*-\d+)(?:[/?#].*)?", value
    )
    if not match:
        raise Stop("Expected a Linear issue ID or URL")
    return match[1].upper()


def read_json(path):
    return json.loads(path.read_text()) if path.exists() else {}


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(f".{os.getpid()}.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    tmp.replace(path)


def execute(*args, stdin="", timeout=120, env=None, ok=True, stdout=sp.PIPE):
    with sp.Popen(
        args,
        stdin=sp.PIPE,
        stdout=stdout,
        stderr=sp.PIPE,
        text=True,
        errors="replace",
        env=env,
        start_new_session=True,
    ) as proc:
        try:
            out, err = proc.communicate(stdin, timeout=timeout)
        except (sp.TimeoutExpired, KeyboardInterrupt):
            os.killpg(proc.pid, signal.SIGKILL)
            proc.communicate()
            raise Stop(f"Timeout or interrupt during {args[0]}") from None
        if ok and proc.returncode:
            raise Stop(f"{args[0]} failed ({proc.returncode})\n{(err or out or '')[-1500:]}")
        return sp.CompletedProcess(args, proc.returncode, out, err)


def output(*args, **kwargs):
    return execute(*args, **kwargs).stdout.strip()


def git(*args):
    return output("git", *args)


def child_env():
    env = os.environ.copy()
    env.update(
        CI="true",
        GIT_TERMINAL_PROMPT="0",
        TE_TOOLPRUNE="off",
        COREPACK_ENABLE_AUTO_PIN="0",
        COREPACK_ENABLE_DOWNLOAD_PROMPT="0",
    )
    for key in ("GH_TOKEN", "GITHUB_TOKEN", "CODER_SESSION_TOKEN", "LINEAR_API_KEY"):
        env.pop(key, None)
    return env
