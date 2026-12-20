"""Use real Git repositories. Replace only model and hosted service boundaries."""

import contextlib
import io
import json
import os
import subprocess as sp
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import ci
import pipeline
from common import Stop, git, issue_id
from pipeline import Delivery
from project import commands
from remote import FILES, archive, remote


def check(status):
    return {
        "__typename": "CheckRun",
        "name": "build",
        "status": "IN_PROGRESS" if status == "RUNNING" else "COMPLETED",
        "conclusion": status,
    }


class Rules(unittest.TestCase):
    def test_linear_input(self):
        for value in ("ABC-52", "abc-52", "https://linear.app/team/issue/ABC-52/title"):
            self.assertEqual(issue_id(value), "ABC-52")
        for value in ("abc-1;ls", "https://other.invalid/x/issue/T-2", "../T-2"):
            with self.assertRaises(Stop):
                issue_id(value)

    def test_log_budget(self):
        message = "error TS123: bad type"
        self.assertEqual(ci.excerpt((message + "\n") * 5000), message)
        self.assertLessEqual(len(ci.excerpt("x" * 80000)), 2400)

    def test_incomplete_checks(self):
        for statuses in ([], ["SKIPPED"], ["CANCELLED"], ["FAILURE", "RUNNING"]):
            self.assertIsNone(ci.classify(list(map(check, statuses))))
        self.assertEqual(ci.classify([check("SUCCESS"), check("SKIPPED")]), [])
        self.assertEqual(ci.classify([{"state": "SUCCESS"}]), [])
        self.assertEqual(ci.classify([check("FAILURE")]), [check("FAILURE")])

    def test_deploy_allowlist(self):
        import tarfile

        with tarfile.open(fileobj=io.BytesIO(archive())) as bundle:
            self.assertEqual(bundle.getnames(), list(FILES))
            self.assertTrue(all(entry.isfile() for entry in bundle))

    def test_remote_quoting(self):
        config = {"coder": {"repo": "/work/a dir; echo bad", "workspace": "night"}}
        with patch("remote.read_json", return_value=config), patch("remote.ssh") as ssh:
            remote("night", "ABC-1")
            job = ssh.call_args.args[1]
            self.assertIn("tmux new-session -d", job)
            self.assertIn("'/work/a dir; echo bad'", job)
            self.assertIn("harness-ABC-1", job)


class GitFlow(unittest.TestCase):
    def setUp(self):
        stack = contextlib.ExitStack()
        self.addCleanup(stack.close)
        self.root = Path(stack.enter_context(tempfile.TemporaryDirectory()))
        stack.enter_context(contextlib.chdir(self.root))
        stack.enter_context(
            patch.dict(
                os.environ,
                {
                    "HOME": str(self.root),
                    "GIT_CONFIG_NOSYSTEM": "1",
                    "GIT_AUTHOR_NAME": "Test",
                    "GIT_AUTHOR_EMAIL": "test@example.org",
                    "GIT_COMMITTER_NAME": "Test",
                    "GIT_COMMITTER_EMAIL": "test@example.org",
                },
            )
        )
        git("init", "--bare", "-b", "main", "origin.git")
        git("init", "-b", "main", "work")
        os.chdir("work")
        git("remote", "add", "origin", str(self.root / "origin.git"))
        self.calls = self.root / "checks"
        self.steps = {
            name: ["sh", "-c", f'echo {name} >> "{self.calls}"'] for name in ["typecheck", "lint", "test"]
        }
        Path(".harness.json").write_text(json.dumps({"checks": self.steps}))
        git("add", ".")
        git("commit", "-m", "init")
        git("push", "origin", "main")
        git("clone", str(self.root / "origin.git"), "../peer")
        stack.enter_context(patch.object(pipeline, "DATA", self.root))
        stack.enter_context(patch.object(pipeline, "CONFIG", self.root / "config"))
        self.delivery = Delivery("ENG-12")
        self.branch = "codex/eng-12"
        self.publish = []
        self.edits = 0

    def change(self, prompt, fields):
        if fields == pipeline.PLAN:
            return {
                "issue": "ENG-12",
                "branch": self.branch,
                "plan": "Fix",
                "acceptance": "Test",
                "summary": "Plan",
            }
        self.edits += 1
        Path("code.ts").write_text(f"export const n = {self.edits};\n")
        return {
            "commit": "fix: issue",
            "title": "Fix",
            "body": "Fix ENG-12",
            "issue": "ENG-12",
            "branch": self.branch,
            "plan": "Fix",
            "acceptance": "Test",
        }

    def github(self, *args, **kwargs):
        if args[:3] == ("gh", "pr", "create"):
            self.publish.append(args)
            return "https://github.com/test/repo/pull/42"
        if args[0] == "gh":
            return ""
        return sp.check_output(args, text=True).strip()

    def peer_push(self):
        def peer(*args):
            return git("-C", "../peer", *args)

        peer("fetch", "origin")
        peer("switch", "-C", self.branch, f"origin/{self.branch}")
        (self.root / "peer/other.txt").write_text("peer edit")
        peer("add", ".")
        peer("commit", "-m", "peer update")
        peer("push", "origin", self.branch)
        return peer("rev-parse", "HEAD")

    def info(self, statuses):
        return {
            "headRefName": self.branch,
            "headRefOid": ci.fetch_head(self.branch),
            "statusCheckRollup": list(map(check, statuses)),
        }

    def deliver(self, polls, *, local=False):
        monitor = ci.monitor

        def fast(*args):
            return monitor(*args, interval=0, timeout=10)

        with (
            patch.object(self.delivery, "codex", self.change),
            patch("pipeline.output", self.github),
            patch("ci.monitor", fast),
            patch("ci.pr_info", side_effect=polls),
        ):
            self.delivery.run(local=local)

    def test_batch_repairs_and_skip_missing_reviewer(self):
        polls = iter(
            [
                ["FAILURE", "RUNNING"],
                ["FAILURE"] * 2,
                ["FAILURE"] * 2,
                ["FAILURE"] * 2,
                ["SUCCESS"],
                ["SUCCESS"],
            ]
        )
        self.deliver(lambda _: self.info(next(polls)))
        self.assertEqual(self.edits, 2)
        outcome = json.loads(self.delivery.outcome.path.read_text())
        self.assertEqual(outcome["status"], "green")
        self.assertEqual(outcome["repairs"], 1)
        self.assertIn("ci", outcome["seconds"])
        self.assertEqual(len(self.publish), 1)
        self.assertIn("skipped", self.publish[0][-1])
        self.assertEqual(self.calls.read_text().splitlines(), list(self.steps) * 2)
        self.assertEqual(git("rev-list", "--count", "origin/main..HEAD"), "2")
        self.assertEqual(git("rev-parse", "HEAD"), ci.fetch_head(self.branch))

    def test_pull_peer_commit_and_keep_watching(self):
        calls = 0

        def poll(_):
            nonlocal calls
            calls += 1
            if calls == 2:
                self.peer_push()
            return self.info(["SUCCESS"])

        self.deliver(poll)
        self.assertEqual(calls, 3)
        self.assertEqual(Path("other.txt").read_text(), "peer edit")
        self.assertEqual(self.edits, 1)

    def test_concurrent_update_during_repair(self):
        calls = 0

        def poll(_):
            nonlocal calls
            calls += 1
            if calls == 3:
                self.peer_push()
            return self.info(["FAILURE" if calls < 6 else "SUCCESS"])

        self.deliver(poll)
        self.assertEqual(Path("other.txt").read_text(), "peer edit")
        self.assertTrue(git("branch", "--list", "codex/saved-*"))
        self.assertEqual(ci.fetch_head(self.branch), git("rev-parse", "HEAD"))
        self.assertEqual(self.edits, 3)

    def test_retry_after_setup_interruption(self):
        with patch("project.prepare", side_effect=Stop("Registry login needed")), self.assertRaises(Stop):
            self.deliver([], local=True)
        self.assertEqual(git("branch", "--show-current"), self.branch)
        self.deliver([], local=True)
        self.assertEqual(git("diff", "--cached", "--name-only"), "code.ts")

    def test_failed_checks_never_push(self):
        self.steps["lint"] = ["false"]
        with patch("project.commands", return_value=self.steps), self.assertRaises(Stop):
            self.deliver([])
        self.assertEqual(self.publish, [])
        self.assertEqual(git("ls-remote", "--heads", "origin", self.branch), "")
        self.assertEqual(self.calls.read_text().splitlines(), ["typecheck", "test"] * 3)

    def test_local_review(self):
        self.delivery.review = {"command": ["git", "diff", "--cached", "--check"]}
        self.deliver([], local=True)
        self.assertEqual(git("diff", "--cached", "--name-only"), "code.ts")
        self.assertFalse(self.publish)

    def test_plan_and_usage(self):
        def codex(*args, **kwargs):
            self.assertIn("read-only", args)
            result = {key: "x" for key in pipeline.PLAN}
            result.update(issue="ENG-12", blocker="")
            args[args.index("-o") + 1].write_text(json.dumps(result))
            line = json.dumps({"type": "turn.completed", "usage": {"input_tokens": 130}})
            return sp.CompletedProcess(args, 0, line, "")

        with patch("pipeline.execute", codex):
            self.delivery.run(plan_only=True)
        self.assertEqual(self.delivery.usage[0]["usage"]["input_tokens"], 130)
        self.assertEqual(git("branch", "--show-current"), "main")

    def test_review_instructions(self):
        instructions = self.root / "review.md"
        instructions.write_text("Check invariants")
        self.delivery.review = {"instructions": str(instructions)}

        def reviewer(*args, **kwargs):
            if args[0] != "claude":
                return original(*args, **kwargs)
            self.assertIn("Check invariants", kwargs["stdin"])
            self.assertIn("code.ts", kwargs["stdin"])
            data = {"structured_output": {"verdict": "PASS", "findings": ""}}
            return sp.CompletedProcess(args, 0, json.dumps(data), "")

        original = pipeline.execute
        with patch("pipeline.execute", reviewer):
            self.deliver([], local=True)

    def test_reviewer_failure(self):
        self.delivery.review = {"command": ["false"]}
        with self.assertRaises(Stop):
            self.deliver([])
        self.assertFalse(self.publish)

    def test_missing_gates_and_dirty_checkout(self):
        with self.assertRaises(Stop):
            commands({})
        Path("package.json").write_text(json.dumps({"scripts": {"type-check": "tsc", "lint": "eslint"}}))
        self.assertEqual(commands({})["typecheck"], ["npm", "run", "type-check"])
        initial = Path.cwd()
        self.deliver([], local=True)
        self.assertNotEqual(initial, Path.cwd())
        self.assertEqual(git("diff", "--cached", "--name-only"), "code.ts")
        self.assertEqual(git("-C", str(initial), "branch", "--show-current"), "main")
        self.assertEqual(git("-C", str(initial), "status", "--porcelain"), "?? package.json")


if __name__ == "__main__":
    unittest.main()
