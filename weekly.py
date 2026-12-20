"""Generate local, evidence-based recommendations without a model call."""

import os
import plistlib
import shutil
import subprocess as sp
import sys
from collections import Counter
from datetime import datetime, timedelta
from statistics import median

from common import DATA
from memory import events


def recommendations(rows):
    elapsed = Counter()
    failures = Counter()
    for row in rows:
        elapsed.update(row["seconds"])
        failures.update(row["failures"])
    total = sum(row["duration"] for row in rows)
    green = sum(row["status"] == "green" for row in rows)
    repairs = sum(row["repairs"] for row in rows)
    blocked = sum(row["status"] == "blocked" for row in rows)
    lines = [
        f"{len(rows)} runs, {green} green PRs, {blocked} blocked, {repairs} CI repair attempts.",
        f"Median run time {median(r['duration'] for r in rows):.0f}s. Total CI wait {elapsed['ci']:.0f}s.",
    ]
    ideas = []
    if elapsed["ci"] >= 300 or elapsed["ci"] > max(60, total * 0.3):
        ideas.append(
            f"CI took {elapsed['ci']:.0f}s. Measure queue time separately. Cache dependencies and split the slowest job."
        )
    if repairs:
        ideas.append(
            f"{repairs} CI repair attempts. Compare local checks with CI and reproduce missing checks before push."
        )
    if elapsed["setup"] >= 120 or failures["setup"]:
        ideas.append(
            f"Setup took {elapsed['setup']:.0f}s with {failures['setup']} failures. Pin the toolchain and cache the package store by lockfile."
        )
    external = sum(row.get("external_updates", 0) for row in rows)
    if external:
        lines.append(
            f"{external} external branch updates observed. Intent unverified. Excluded from correction counts."
        )
    checks = [(key, seconds) for key, seconds in elapsed.items() if key.startswith("check/")]
    if checks:
        slow, seconds = max(checks, key=lambda pair: pair[1])
        if seconds >= 60:
            ideas.append(
                f"{slow[6:]} took {seconds:.0f}s locally. Profile it and test incremental execution against the full suite."
            )
    recurring = Counter({k: n for k, n in failures.items() if k.startswith("check/")})
    for key, count in recurring.most_common(2):
        ideas.append(
            f"{key[6:]} failed {count} times. Add a focused regression check and document the expected pattern."
        )
    if elapsed["agent"] >= 300 and elapsed["agent"] > total * 0.5:
        ideas.append(
            f"Implementation took {elapsed['agent']:.0f}s. Map the relevant modules and test commands in AGENTS.md."
        )
    if not ideas:
        ideas.append("No clear bottleneck yet. Collect more runs before changing the workflow.")
    return "\n\n".join(lines) + "\n\n" + "\n".join(f"- {idea}" for idea in ideas)


def intervention_review(notes):
    effects = Counter(row["effect"] for row in notes)
    kinds = Counter(row["kind"] for row in notes)
    causes = Counter(row["cause"] for row in notes)

    def counts(values):
        return ", ".join(f"{key} {count}" for key, count in values.most_common())

    lines = [
        "### Follow-ups",
        counts(kinds),
        f"Contributors: {counts(causes)}.",
        f"Impact: {counts(effects)}.",
    ]
    lines.append("### Feedback for the operator")
    for item in notes:
        lines.append(
            f"**{item['issue']} · {item['kind']} · {item['effect']}** — {item['request']}  \n"
            f"Evidence: {item['evidence']}  \nWhy ({item['cause']}): {item['reason']}  \n"
            f"Without intervention (estimate): {item['without']}  \n"
            f"Prevention: {item['prevention']}  \nFeedback: {item['coach']}"
        )
    return "\n\n".join(lines)


def report(due=False, now=None):
    now = now or datetime.now()
    monday = now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=now.weekday())
    if due and now < monday + timedelta(hours=9):
        return
    end = monday if due else now
    start = end - timedelta(days=7)
    folder = DATA / "reports"
    path = folder / (f"week-{start.date()}.md" if due else "preview.md")
    if due and path.exists():
        return
    sections = []
    for repo in sorted((DATA / "memory").glob("*")):

        def in_week(row):
            when = datetime.fromisoformat(row["finished"]).astimezone().replace(tzinfo=None)
            return start <= when < end

        rows = list(filter(in_week, events(repo)))
        notes = list(filter(in_week, events(repo / "feedback")))
        if rows or notes:
            section = [f"## {repo.name}"]
            if rows:
                section.append(recommendations(rows))
            if notes:
                section.append(intervention_review(notes))
            sections.append("\n\n".join(section))
    if not sections and due:
        return
    folder.mkdir(parents=True, exist_ok=True)
    text = f"# Delivery review · {start.date()} to {end.date()}\n\n"
    text += "\n\n".join(sections) or "No runs recorded in the last seven days."
    path.write_text(text + "\n")
    print(path if due else text)
    if due:
        message = f"Weekly delivery review ready in ~/.local/share/harness/reports/{path.name}"
        if sys.platform == "darwin" and shutil.which("osascript"):
            sp.run(
                ["osascript", "-e", f'display notification "{message}" with title "Harness"'], check=False
            )
        elif shutil.which("notify-send"):
            sp.run(["notify-send", "Harness", message], check=False)


def schedule(home):
    """Use a user timer where available. CLI startup covers sleeping or headless hosts."""
    label = "local.harness.weekly"
    if sys.platform == "darwin":
        path = home / f"Library/LaunchAgents/{label}.plist"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(
            plistlib.dumps(
                {
                    "Label": label,
                    "ProgramArguments": [str(home / ".local/bin/harness"), "weekly", "--due"],
                    "StartCalendarInterval": {"Weekday": 1, "Hour": 9, "Minute": 0},
                }
            )
        )
        domain = f"gui/{os.getuid()}"
        if (
            sp.run(["launchctl", "print", f"{domain}/{label}"], check=False, capture_output=True).returncode
            == 0
        ):
            return True
        return sp.run(["launchctl", "bootstrap", domain, path], check=False).returncode == 0
    if shutil.which("systemctl"):
        units = home / ".config/systemd/user"
        units.mkdir(parents=True, exist_ok=True)
        (units / "harness-weekly.service").write_text(
            "[Service]\nType=oneshot\nExecStart=%h/.local/bin/harness weekly --due\n"
        )
        (units / "harness-weekly.timer").write_text(
            "[Timer]\nOnCalendar=Mon *-*-* 09:00:00\nPersistent=true\n[Install]\nWantedBy=timers.target\n"
        )
        if not sp.run(["systemctl", "--user", "daemon-reload"], check=False).returncode:
            return not sp.run(
                ["systemctl", "--user", "enable", "--now", "harness-weekly.timer"], check=False
            ).returncode
    return False
