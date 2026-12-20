"""Install the weekly user timer without elevated privileges."""

import os
import plistlib
import shutil
import subprocess as sp
import sys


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
