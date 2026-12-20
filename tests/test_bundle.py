"""Exercise the same files on the laptop and in Coder."""

import io
import os
import subprocess as sp
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from harness.bundle import FILES, archive
from harness.delivery.coder import remote
from harness.runtime import ROOT


class RuntimeBundle(unittest.TestCase):
    def test_deploy_allowlist(self):

        with tarfile.open(fileobj=io.BytesIO(archive())) as bundle:
            self.assertEqual(bundle.getnames(), list(FILES))
            self.assertTrue(all(entry.isfile() for entry in bundle))

    def test_remote_quoting(self):
        config = {"coder": {"repo": "/work/a dir; echo bad", "workspace": "night"}}
        with (
            patch("harness.delivery.coder.read_json", return_value=config),
            patch("harness.delivery.coder.ssh") as ssh,
        ):
            remote("night", "ABC-1")
            job = ssh.call_args.args[1]
            self.assertIn("tmux new-session -d", job)
            self.assertIn("'/work/a dir; echo bad'", job)
            self.assertIn("harness-ABC-1", job)

    def test_all_package_modules_are_shipped(self):
        modules = {str(p.relative_to(ROOT)) for p in (ROOT / "src/harness").rglob("*.py")}
        self.assertEqual(modules, {name for name in FILES if name.endswith(".py")})
        self.assertEqual(len(FILES), len(set(FILES)))

    def test_launch_unpacked_runtime_from_another_directory(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            app = home / "standalone app"
            with tarfile.open(fileobj=io.BytesIO(archive())) as bundle:
                bundle.extractall(app, filter="data")
            # Deliberately shadow package names in the project.
            (home / "harness.py").write_text("raise RuntimeError('loaded project code')")
            launcher = home / "bin/harness"
            launcher.parent.mkdir()
            launcher.symlink_to(app / "harness")
            env = {**os.environ, "HOME": str(home), "PYTHONPATH": str(home)}
            for command in ([launcher, "--help"], [app / "setup.sh", "--dry-run"]):
                result = sp.run(command, cwd=home, env=env, text=True, capture_output=True, check=True)
                self.assertIn("weekly", result.stdout)

    def test_agent_instructions_and_skill_pins_are_shipped(self):
        for name in ("docs/setup.md", "docs/review.md", "config/sources.json"):
            self.assertIn(name, FILES)
        self.assertIn("docs/setup.md", (ROOT / "setup.sh").read_text())
        self.assertIn("](review.md)", (ROOT / "docs/setup.md").read_text())
