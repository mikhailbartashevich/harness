"""Test repository isolation, correction evidence and scheduled reporting."""

import plistlib
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

from harness.insights import memory, scheduler, weekly
from harness.runtime import save


def note(**changes):
    return {
        "kind": "correction",
        "cause": "agent",
        "effect": "helped",
        "request": "Keep the filter after reload.",
        "evidence": "The original acceptance criteria covered reload.",
        "reason": "The first implementation missed the reload path.",
        "without": "Reload would have lost the filter.",
        "prevention": "Exercise persisted filters in a reload test.",
        "coach": "The correction caught a missing behavior.",
        **changes,
    }


class Memory(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name)
        self.folder = self.data / "memory/demo"
        with patch("harness.insights.memory.repository", return_value="demo"):
            self.outcome = memory.Outcome(self.data, "ENG-1", "001")

    def test_learn_only_from_green_and_supersede_after_correction(self):
        row = self.outcome
        row.write()
        self.assertFalse(memory.recall(self.folder))
        row.complete("green", [{"commit": "Persist filter", "lesson": "Navigation is sufficient."}])
        row.write()
        self.assertIn("Navigation", memory.recall(self.folder))
        memory.feedback(self.folder, "ENG-1", note())
        context = memory.recall(self.folder)
        self.assertIn("reload test", context)
        self.assertNotIn("Navigation", context)
        self.assertFalse(memory.recall(self.data / "memory/other"))

    def test_unknown_evidence_and_private_data(self):
        row = memory.feedback(
            self.folder, "ENG-1", note(evidence="Unknown", cause="user", effect="harmful")
        )
        self.assertEqual(row["cause"], "unknown")
        self.assertEqual(row["effect"], "unknown")
        with self.assertRaises(ValueError):
            memory.feedback(self.folder, "ENG-1", note(request="Open https://example.com/token"))
        self.assertEqual(len(list(memory.events(self.folder / "feedback"))), 1)

    def test_weekly_report(self):
        last_week = datetime(2026, 12, 16, 13).astimezone().isoformat()
        row = self.outcome.row
        row.update(duration=1100, finished=last_week, repairs=1, status="green", external_updates=2)
        row["seconds"].update(ci=850, setup=125)
        save(self.outcome.path, row)
        for i, effect in enumerate(("helped", "redundant", "unknown", "harmful")):
            save(
                self.folder / f"feedback/{i}.json",
                note(finished=last_week, issue=f"ENG-{i}", effect=effect),
            )
        with (
            patch("harness.insights.weekly.DATA", self.data),
            patch("harness.insights.weekly.shutil.which", return_value=None),
        ):
            weekly.report(True, datetime(2026, 12, 21, 8))
            self.assertFalse((self.data / "reports").exists())
            weekly.report(True, datetime(2026, 12, 21, 9))
            report = self.data / "reports/week-2026-12-14.md"
            text = report.read_text()
            self.assertIn("CI took 850s", text)
            self.assertIn("Setup took 125s", text)
            self.assertIn("2 external branch updates", text)
            self.assertIn("correction 4", text)
            self.assertIn("redundant 1", text)
            self.assertIn("harmful 1", text)
            self.assertIn(note()["prevention"], text)
            self.assertIn(note()["coach"], text)
            self.assertIn(note()["without"], text)
            first = report.stat().st_mtime_ns
            weekly.report(True, datetime(2026, 12, 22, 10))
            self.assertEqual(first, report.stat().st_mtime_ns)

    def test_scheduler(self):
        with patch("harness.insights.scheduler.sp.run") as run:
            run.return_value.returncode = 0
            with patch("harness.insights.scheduler.sys.platform", "darwin"):
                self.assertTrue(scheduler.schedule(self.data))
                spec = plistlib.loads(
                    (self.data / "Library/LaunchAgents/local.harness.weekly.plist").read_bytes()
                )
                self.assertEqual(spec["StartCalendarInterval"]["Weekday"], 1)
                self.assertEqual(spec["ProgramArguments"][-2:], ["weekly", "--due"])
            with (
                patch("harness.insights.scheduler.sys.platform", "linux"),
                patch("harness.insights.scheduler.shutil.which", return_value="systemctl"),
            ):
                self.assertTrue(scheduler.schedule(self.data))
                self.assertIn("Mon", (self.data / ".config/systemd/user/harness-weekly.timer").read_text())
