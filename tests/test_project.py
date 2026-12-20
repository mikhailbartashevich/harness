"""Exercise the actual npm CLI with a local dependency. No registry access."""

import contextlib
import os
import shutil
import subprocess as sp
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from harness.runtime import Stop, git, output, save
from harness.setup import install, project, toolchain


class Project(unittest.TestCase):
    def setUp(self):
        stack = contextlib.ExitStack()
        self.addCleanup(stack.close)
        self.root = Path(stack.enter_context(tempfile.TemporaryDirectory()))
        stack.enter_context(contextlib.chdir(self.root))
        stack.enter_context(patch.dict(os.environ, {"HOME": str(self.root), "npm_config_offline": "true"}))
        stack.enter_context(patch.object(project, "DATA", self.root / "state"))
        self.work = self.root / "work"
        git("init", "-q", str(self.work))
        os.chdir(self.work)

    @unittest.skipUnless(shutil.which("npm"), "npm unavailable")
    def test_first_install_reuse_and_restore(self):
        save(Path("lib/package.json"), {"name": "local-demo", "version": "1.0.0"})
        save(
            Path("package.json"),
            {
                "name": "fixture",
                "version": "1.0.0",
                "dependencies": {"local-demo": "file:lib"},
                "scripts": {"typecheck": "node --version", "lint": "node --version"},
            },
        )
        output("npm", "install", "--package-lock-only", "--offline", "--ignore-scripts")
        git("add", ".")
        git("-c", "user.name=Demo", "-c", "user.email=demo@example.org", "commit", "-qm", "test")
        lock = Path("package-lock.json").read_bytes()
        checks = project.prepare({})
        self.assertEqual(checks["lint"], ["npm", "run", "lint"])
        dep = Path("node_modules/local-demo")
        self.assertTrue(dep.exists())
        with patch.object(toolchain, "execute", wraps=toolchain.execute) as run:
            project.prepare({})
            self.assertFalse(any(c.args[:2] == ("npm", "ci") for c in run.call_args_list))
        shutil.rmtree("node_modules")
        project.prepare({})
        self.assertTrue(dep.exists())
        self.assertEqual(Path("package-lock.json").read_bytes(), lock)
        self.assertEqual(git("status", "--porcelain"), "")

    def test_assistant_only_for_unknown_scripts(self):
        save(Path("package.json"), {"scripts": {"lint": "lint", "verify:typing": "tsc"}})
        git("add", "package.json")

        def agent(*args, **kwargs):
            self.assertEqual(args[0], "codex")
            self.assertIn("read-only", args)
            save(
                args[args.index("-o") + 1], {"manager": "npm", "typecheck": "verify:typing", "blocker": ""}
            )

        with (
            patch("harness.setup.project.execute", side_effect=agent) as call,
            patch("harness.setup.project.ensure_tools", return_value=[]),
        ):
            for _ in range(2):
                checks = project.prepare({})
                self.assertEqual(checks["typecheck"], ["npm", "run", "verify:typing"])
            self.assertEqual(call.call_count, 1)

    def test_agent_cannot_invent_shell_commands(self):
        def agent(*args, **kwargs):
            save(args[args.index("-o") + 1], {"manager": "npm", "lint": "touch unexpected", "blocker": ""})

        with patch("harness.setup.project.execute", side_effect=agent), self.assertRaises(Stop):
            project.ask_setup({"scripts": {"check": "eslint"}}, {"lint"}, "npm", self.root / "plan.json")

    def test_independent_runtime_and_path(self):
        app = self.root / "app"
        with (
            patch.object(install, "APP", app),
            patch.object(install, "HOME", self.root),
            patch.dict(os.environ, {"SHELL": "/bin/zsh", "ZDOTDIR": str(self.root)}),
        ):
            for _ in range(2):
                install.install_runtime()
                install.install_path()
            self.assertEqual((self.root / ".zshrc").read_text().count("# Harness CLI"), 1)
            self.assertTrue((app / "skills/delivery-feedback/SKILL.md").is_file())
            result = sp.run([app / "harness", "--help"], check=True, capture_output=True, text=True)
            self.assertIn("weekly", result.stdout)

    def test_pinned_manager_and_node(self):
        Path(".nvmrc").write_text("v22.10.0")
        with patch.object(toolchain, "ensure_tool", return_value="1.0.0") as ensure:
            toolchain.ensure_tools({}, "pnpm", "9.1.0")
            self.assertEqual(
                [c.args for c in ensure.call_args_list], [("node", "22.10.0"), ("pnpm", "9.1.0")]
            )
