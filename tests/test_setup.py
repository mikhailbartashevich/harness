"""Run the installer twice with isolated tool shims and no network."""

import subprocess as sp
import tempfile
import tomllib
import unittest
from pathlib import Path
from unittest.mock import patch

from harness.setup import install


class Setup(unittest.TestCase):
    def test_linux_node_upgrade(self):
        with tempfile.TemporaryDirectory() as path:
            home = Path(path)
            local = home / ".local/bin"
            local.mkdir(parents=True)
            system = home / "system"
            system.mkdir()

            def tool(directory, name, script):
                binary = directory / name
                binary.write_text("#!/bin/sh\n" + script + "\n")
                binary.chmod(0o755)

            for name in ("git", "gh", "tmux", "rg", "curl", "codex", "claude", "ast-grep", "python3"):
                tool(local, name, "exit 0")
            tool(local, "uname", "echo Linux")
            tool(
                local,
                "npm",
                """set -eu
echo "$@" >> "$HOME/installs"
printf '#!/bin/sh\\nexit 0\\n' > "$HOME/.local/bin/node"
chmod +x "$HOME/.local/bin/node" """,
            )
            tool(system, "node", "exit 1")
            # The installer adds /usr/local/bin before PATH. Use a disposable
            # copy without machine-specific Homebrew paths for this simulation.
            script = (install.ROOT / "setup.sh").read_text()
            setup = home / "setup.sh"
            setup.write_text(script.replace("/opt/homebrew/bin:/usr/local/bin:", ""))
            for _ in range(2):
                sp.run(
                    ["bash", setup, "--workspace"],
                    check=True,
                    capture_output=True,
                    env={"HOME": path, "PATH": f"{system}:/usr/bin:/bin"},
                )
            calls = (home / "installs").read_text().splitlines()
            self.assertEqual(len(calls), 1)
            self.assertTrue(calls[0].endswith("node@22"))

    def test_preserve_mcp_config(self):
        with tempfile.TemporaryDirectory() as path, patch.object(install, "CODEX", Path(path)):
            config = Path(path) / "config.toml"
            original = '[mcp_servers.linear]\nurl = "https://example.org/custom"\n'
            config.write_text(original)
            with patch(
                "harness.setup.install.sp.run", return_value=sp.CompletedProcess([], 0, "configured")
            ):
                install.install_mcp()
                first = config.read_text()
                install.install_mcp()
            self.assertEqual(config.read_text(), first)
            self.assertTrue(first.startswith(original))
            self.assertEqual(set(tomllib.loads(first)["mcp_servers"]), set(install.SERVERS))
