import { existsSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { assess, concise, Memory, Metrics, repository } from "../src/insights/memory.js";
import { report } from "../src/insights/weekly.js";
import { git, output, save, text } from "../src/runtime.js";
import { cli, sandbox, shim } from "./sandbox.js";

sandbox();
const note = {
  kind: "correction",
  cause: "agent",
  effect: "helped",
  request: "Check reload",
  evidence: "Regression test failed",
  without: "Broken refresh",
  prevention: "Add a reload test",
  reason: "Missed state reset",
  coach: "Include refresh in acceptance",
};
const lastWeek = "2026-12-16T13:00:00+01:00";
function outcome() {
  const row = new Metrics("ENG-1").finish();
  row.status = "green";
  row.lessons = ["Navigation uses query state"];
  row.finished = lastWeek;
  return row;
}
let db: Memory;
beforeEach(() => {
  db = new Memory("../data");
});
afterEach(() => db.close());
it("learns only from green runs and supersedes corrected lessons", () => {
  db.add("repo", { ...outcome(), status: "blocked" });
  expect(db.recall("repo")).toBe("");
  db.add("repo", outcome());
  expect(db.recall("repo")).toContain("Navigation");
  db.add("repo", assess("ENG-1", note));
  expect(db.recall("repo")).toContain("reload test");
  expect(db.recall("repo")).not.toContain("Navigation");
  expect(db.recall("elsewhere")).toBe("");
});
it("keeps context bounded", () => {
  for (let n = 0; n < 20; n++)
    db.add("repo", { ...outcome(), lessons: [`lesson ${n}`], failures: { [`check/${n}`]: n } });
  expect(JSON.parse(db.recall("repo")).recent_lessons).toHaveLength(3);
  expect(JSON.parse(db.recall("repo")).prior_failed_checks).toHaveLength(3);
});
it("imports previous JSON once and keeps the originals", () => {
  save("../legacy/memory/repo/1.json", outcome());
  save("../legacy/memory/repo/feedback/1.json", assess("ENG-1", note));
  for (let n = 0; n < 2; n++) {
    const memory = new Memory("../legacy");
    const { runs, notes } = memory.entries("repo");
    expect([runs.length, notes.length]).toEqual([1, 1]);
    memory.close();
  }
  expect(existsSync("../legacy/memory/repo/1.json")).toBe(true);
});
it("matches SSH and HTTPS repository identities", () => {
  git("remote", "add", "origin", "git@github.com:demo/project.git");
  const old = repository();
  git("remote", "set-url", "origin", "https://github.com/demo/project");
  expect(repository()).toBe(old);
});
it("avoids attributing blame with no evidence", () => {
  expect(
    assess("ENG-1", { ...note, cause: "user", effect: "harmful", evidence: "Unknown" }),
  ).toMatchObject({ cause: "unknown", effect: "unknown" });
  expect(() => assess("ENG-1", { ...note, request: "See https://example.com/token" })).toThrow();
  expect(concise("user@example.org")).toBe("");
});
it("records feedback via stdin and recalls it from another process", async () => {
  const { execaSync } = await import("execa");
  execaSync(cli, ["feedback", "ENG-1"], { input: JSON.stringify(note) });
  expect(output(cli, ["memory"])).toContain("reload test");
});
it("reports the previous week once after Monday 09:00", () => {
  shim("osascript", "exit 0");
  shim("notify-send", "exit 0");
  db.add("repo", {
    ...outcome(),
    duration: 1100,
    seconds: { ci: 850, setup: 125 },
    repairs: 1,
    external_updates: 2,
  });
  for (const effect of ["helped", "redundant", "harmful", "unknown"])
    db.add("repo", { ...assess("ENG-1", { ...note, effect }), finished: lastWeek });
  const due = (hour: number) => report(db, true, new Date(2026, 11, 21, hour), "../reports");
  expect(due(8)).toBeUndefined();
  expect(due(9)).toContain("week-2026-12-14.md");
  const body = text("../reports/week-2026-12-14.md");
  for (const phrase of [
    "CI took 850s",
    "Setup took 125s",
    "2 external branch updates",
    "correction 4",
    "harmful 1",
    note.coach,
    note.without,
  ])
    expect(body).toContain(phrase);
  expect(due(10)).toBeUndefined();
});
it("schedules with an absolute Node path and no dependency on shell profiles", async () => {
  shim("launchctl", "exit 0");
  shim("systemctl", "exit 0");
  const { schedule } = await import("../src/insights/scheduler.js");
  expect(schedule()).toBe(true);
  const mac = process.platform === "darwin";
  const file = mac
    ? "../Library/LaunchAgents/local.harness.weekly.plist"
    : "../.config/systemd/user/harness-weekly.service";
  expect(text(file)).toContain(process.execPath);
  expect(text(file)).toContain("--due");
  if (mac) expect(output("plutil", ["-lint", file])).toContain("OK");
  else expect(text("../.config/systemd/user/harness-weekly.timer")).toContain("Mon");
});
it("supports a scheduler fallback", async () => {
  vi.stubEnv("PATH", "/nonexistent");
  const { schedule } = await import("../src/insights/scheduler.js");
  expect(schedule()).toBe(false);
});
