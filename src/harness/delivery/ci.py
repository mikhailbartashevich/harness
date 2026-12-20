"""Follow the current PR head. Do not repair a partial set of CI results."""

import json
import re
import time

from harness.runtime import Stop, execute, git, output


def classify(checks):
    failures = []
    passed = False
    for check in checks:
        if check.get("__typename") == "CheckRun":
            if check.get("status") != "COMPLETED":
                return None
            result = check.get("conclusion")
        else:
            result = check.get("state")
        if result == "SUCCESS":
            passed = True
        elif result in {"SKIPPED", "NEUTRAL"}:
            continue
        elif result in {"FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE"}:
            failures.append(check)
        else:
            # Pending, cancelled, action required, stale or unknown. Never report success.
            return None
    return failures if passed or failures else None


def excerpt(log, budget=2400):
    """Deduplicate diagnostic lines and drop Actions timestamps."""
    lines = (re.sub(r"^.*?\t.*?\t[0-9T:.Z-]+ ", "", line).strip() for line in log.splitlines())
    unique = list(dict.fromkeys(filter(None, lines)))
    errors = [
        line for line in unique if re.search(r"error|fail|expected|exception|assert", line, re.IGNORECASE)
    ]
    return "\n".join(errors or unique)[-budget:]


def diagnostics(failures):
    parts = []
    runs = set()
    for check in failures:
        link = check.get("detailsUrl") or check.get("targetUrl") or ""
        name = check.get("name") or check.get("context")
        parts.append(f"{name} {link}")
        match = re.search(r"/actions/runs/(\d+)", link)
        if match:
            runs.add(match[1])
    for run in sorted(runs)[:5]:
        log = execute("gh", "run", "view", run, "--log-failed", ok=False)
        if not log.returncode:
            parts.append(excerpt(log.stdout, 5000 // len(runs)))
    return "\n".join(parts)[:6000]


def pr_info(pr):
    data = json.loads(
        output("gh", "pr", "view", pr, "--json", "state,headRefName,headRefOid,statusCheckRollup")
    )
    if data["state"] != "OPEN":
        raise Stop(f"PR is {data['state']}. No more pushes.")
    return data


def synchronize(branch, remote, notify):
    if git("rev-parse", "HEAD") == remote:
        return
    if git("status", "--porcelain") or git("branch", "--show-current") != branch:
        raise Stop("Local edits or branch change detected. Preserved checkout.")
    ancestor = execute("git", "merge-base", "--is-ancestor", "HEAD", remote, ok=False)
    if not ancestor.returncode:
        git("merge", "--ff-only", remote)
    else:
        # Preserve unpublished fixes or a rewritten remote history. The new CI
        # result decides if the old repair is needed at all.
        backup = f"codex/saved-{git('rev-parse', '--short', 'HEAD')}-{time.time_ns()}"
        git("branch", "-m", backup)
        git("switch", "-c", branch, remote)
        notify(f"Saved previous work in {backup}")
    notify(f"Pulled {remote[:10]}. Following updated PR.")


def fetch_head(branch):
    git("fetch", "--quiet", "origin", f"refs/heads/{branch}")
    return git("rev-parse", "FETCH_HEAD")


def monitor(pr, branch, repair, notify, *, interval=30, timeout=7200, limit=2):
    deadline = time.monotonic() + timeout
    previous = None
    attempts = 0
    while time.monotonic() < deadline:
        info = pr_info(pr)
        if info["headRefName"] != branch:
            raise Stop("PR source branch changed")
        sha = info["headRefOid"]
        if sha != git("rev-parse", "HEAD"):
            remote = fetch_head(branch)
            synchronize(branch, remote, notify)
            previous = None
            if remote != sha:
                time.sleep(interval)
                continue
        checks = info.get("statusCheckRollup") or []
        failures = classify(checks)
        snapshot = (sha, sorted(json.dumps(c, sort_keys=True) for c in checks))
        # Two complete polls allow late jobs to register. No push on pending jobs.
        if failures is None or previous != snapshot:
            if previous != snapshot:
                notify(f"Watching {sha[:10]} ({len(checks)} checks)")
            previous = snapshot
            time.sleep(interval)
            continue
        if fetch_head(branch) != sha:
            previous = None
            time.sleep(interval)
            continue
        if not failures:
            notify(f"CI passed {sha[:10]}")
            return
        if attempts >= limit:
            raise Stop(f"CI still failing after {attempts} repair pushes")
        notify(f"Fixing {len(failures)} failed checks")
        repair(diagnostics(failures))
        # A concurrent push invalidates the diagnosis. Follow the new head,
        # keep our commit in a local branch and retry only if CI still fails.
        remote = fetch_head(branch)
        current = pr_info(pr)
        if remote == sha and current["headRefOid"] == sha:
            pushed = execute("git", "push", "origin", f"HEAD:refs/heads/{branch}", ok=False)
            if pushed.returncode:
                remote = fetch_head(branch)
                if remote == sha:
                    raise Stop(pushed.stderr[-1000:])
            else:
                attempts += 1
                notify(f"Published CI repair {attempts}/{limit}")
        if remote != sha:
            synchronize(branch, remote, notify)
        previous = None
        time.sleep(interval)
    raise Stop("CI timeout. No green result confirmed.")
