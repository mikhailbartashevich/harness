"""Private per-repository outcomes and bounded context for future tickets."""

import hashlib
import json
import re
import time
from collections import Counter
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

from harness.runtime import execute, read_json, save


def repository():
    result = execute("git", "remote", "get-url", "origin", ok=False)
    remote = result.stdout.strip() or str(Path.cwd())
    url = urlsplit(re.sub(r"^git@([^:]+):", r"ssh://\1/", remote))
    identity = f"{url.hostname or ''}{url.path.removesuffix('.git')}"
    label = re.sub(r"[^a-zA-Z0-9._-]", "-", Path(identity).name)[:48]
    return f"{label}-{hashlib.sha256(identity.encode()).hexdigest()[:12]}"


def concise(text):
    text = " ".join(text.split())
    if re.search(
        r"https?://|password|secret|token[=:]|api[_-]?key|gh[pousr]_|sk-|[\w-]{40,}|@|\x1b",
        text,
        re.IGNORECASE,
    ):
        return ""
    return text[:200]


def recall(folder):
    lessons = []
    failures = Counter()
    corrections = list(events(folder / "feedback", 12))
    superseded = {event["issue"] for event in corrections if event["kind"] in {"correction", "manual-fix"}}
    for event in corrections:
        if event["cause"] in {"agent", "tests", "repository", "ticket", "environment"}:
            note = event["prevention"]
            if note not in lessons:
                lessons.append(note)
    for row in events(folder, 12):
        if row.get("status") != "green" or row["issue"] in superseded:
            continue
        failures.update(row["failures"])
        for note in row["lessons"]:
            if note and note not in lessons:
                lessons.append(note)
    if not lessons and not failures:
        return ""
    return json.dumps(
        {"recent_lessons": lessons[:3], "prior_failed_checks": failures.most_common(3)}, ensure_ascii=False
    )


class Outcome:
    def __init__(self, data, issue, run):
        self.folder = data / "memory" / repository()
        self.path = self.folder / f"{run}.json"
        self.started = time.monotonic()
        self.row = {
            "issue": issue,
            "status": "blocked",
            "seconds": Counter(),
            "failures": Counter(),
            "lessons": [],
            "repairs": 0,
            "summary": "",
        }

    @contextmanager
    def measure(self, key):
        start = time.monotonic()
        try:
            yield
        except Exception:
            self.row["failures"][key] += 1
            raise
        finally:
            self.row["seconds"][key] += round(time.monotonic() - start, 2)

    def complete(self, status, summaries):
        self.row["status"] = status
        self.row["summary"] = concise(summaries[0]["commit"])
        self.row["lessons"] = list(
            dict.fromkeys(
                note for change in reversed(summaries) if (note := concise(change.get("lesson", "")))
            )
        )[:2]

    def write(self):
        self.row.update(
            finished=datetime.now().astimezone().isoformat(),
            duration=round(time.monotonic() - self.started, 2),
        )
        save(self.path, self.row)


# The conversational agent already has the evidence. Store its short assessment,
# never the full prompt, tool payloads or conversation history.
KINDS = {"clarification", "correction", "manual-fix", "scope-change", "override", "repeat"}
CAUSES = {"ticket", "repository", "agent", "tests", "environment", "user", "new-scope", "unknown"}
EFFECTS = {"helped", "redundant", "harmful", "unknown"}
NOTES = ("request", "evidence", "reason", "without", "prevention", "coach")


def feedback(folder, issue, entry):
    if (
        not isinstance(entry, dict)
        or entry.get("kind") not in KINDS
        or entry.get("cause") not in CAUSES
        or entry.get("effect") not in EFFECTS
    ):
        raise ValueError("Invalid feedback classification")
    record = {"issue": issue, **{key: entry[key] for key in ("kind", "cause", "effect")}}
    for key in NOTES:
        value = entry.get(key)
        if not isinstance(value, str) or not concise(value):
            raise ValueError(f"Missing or sensitive feedback field: {key}")
        record[key] = concise(value)
    if record["evidence"].lower() in {"unknown", "none", "n/a"}:
        record.update(
            effect="unknown",
            cause="unknown",
            coach="There is not enough evidence to recommend a change.",
            without="Unknown",
        )
    elif record["without"].lower() in {"unknown", "none", "n/a"}:
        record["effect"] = "unknown"
    record["finished"] = datetime.now().astimezone().isoformat()
    save(folder / "feedback" / f"{time.time_ns()}.json", record)
    return record


def events(folder, limit=None):
    for path in sorted(folder.glob("*.json"), reverse=True)[:limit]:
        try:
            row = read_json(path)
            if isinstance(row, dict) and "finished" in row:
                yield row
        except (ValueError, OSError):
            continue
