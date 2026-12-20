import { join } from "node:path";
import { home, probe, which, write } from "../runtime.js";

export function schedule() {
  const label = "local.harness.weekly";
  if (process.platform === "darwin") {
    const plist = join(home, `Library/LaunchAgents/${label}.plist`);
    const xml = (value: string) =>
      value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    write(
      plist,
      `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array><string>${xml(process.execPath)}</string><string>${xml(join(home, ".local/bin/harness"))}</string><string>weekly</string><string>--due</string></array>
<key>StartCalendarInterval</key><dict>
<key>Weekday</key><integer>1</integer><key>Hour</key><integer>9</integer><key>Minute</key><integer>0</integer>
</dict></dict></plist>\n`,
    );
    const domain = `gui/${process.getuid?.()}`;
    if (!probe("launchctl", ["print", `${domain}/${label}`]).failed)
      probe("launchctl", ["bootout", `${domain}/${label}`]);
    return !probe("launchctl", ["bootstrap", domain, plist]).failed;
  }
  if (!which("systemctl")) return false;
  const units = join(home, ".config/systemd/user");
  write(
    join(units, "harness-weekly.service"),
    `[Service]\nType=oneshot\nExecStart="${process.execPath}" "%h/.local/bin/harness" weekly --due\n`,
  );
  write(
    join(units, "harness-weekly.timer"),
    "[Timer]\nOnCalendar=Mon *-*-* 09:00:00\nPersistent=true\n[Install]\nWantedBy=timers.target\n",
  );
  return (
    !probe("systemctl", ["--user", "daemon-reload"]).failed &&
    !probe("systemctl", ["--user", "enable", "--now", "harness-weekly.timer"]).failed
  );
}
