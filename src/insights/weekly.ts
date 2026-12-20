import { existsSync } from "node:fs";
import { join } from "node:path";
import { data, probe, which, write } from "../runtime.js";
import type { Feedback, Memory, Outcome } from "./memory.js";

function ranked(names: string[]) {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([key, n]) => `${key} ${n}`)
    .join(", ");
}
export function recommendations(rows: Outcome[]) {
  const total = (fn: (row: Outcome) => number) => rows.reduce((sum, row) => sum + fn(row), 0);
  const seconds = (k: string) => Math.round(total((r) => r.seconds[k] ?? 0));
  const fail = (k: string) => total((r) => r.failures[k] ?? 0);
  const duration = rows.map((r) => r.duration).sort((a, b) => a - b);
  const mid = Math.floor(duration.length / 2);
  const median = (duration[mid] + duration[Math.floor((duration.length - 1) / 2)]) / 2;
  const ci = seconds("ci"),
    setup = seconds("setup"),
    agent = seconds("agent"),
    repairs = total((r) => r.repairs),
    external = total((r) => r.external_updates);
  const elapsed = total((r) => r.duration);
  const lines = [
    `${rows.length} runs, ${rows.filter((r) => r.status === "green").length} green PRs, ${rows.filter((r) => r.status === "blocked").length} blocked, ${repairs} CI repair attempts.`,
    `Median run time ${Math.round(median)}s. Total CI wait ${ci}s.`,
  ];
  if (external)
    lines.push(
      `${external} external branch updates observed. Intent unverified. Excluded from correction counts.`,
    );
  const ideas: string[] = [];
  if (ci >= 300 || ci > Math.max(60, elapsed * 0.3))
    ideas.push(
      `CI took ${ci}s. Measure queue time separately. Cache dependencies and split the slowest job.`,
    );
  if (repairs)
    ideas.push(
      `${repairs} CI repair attempts. Compare local checks with CI and reproduce missing checks before push.`,
    );
  if (setup >= 120 || fail("setup"))
    ideas.push(
      `Setup took ${setup}s with ${fail("setup")} failures. Pin the toolchain and cache the package store by lockfile.`,
    );
  const checks = [
    ...new Set(rows.flatMap((r) => Object.keys({ ...r.seconds, ...r.failures }))),
  ].filter((k) => k.startsWith("check/"));
  const slow = checks.sort((a, b) => seconds(b) - seconds(a))[0];
  if (slow && seconds(slow) >= 60)
    ideas.push(
      `${slow.slice(6)} took ${seconds(slow)}s locally. Profile it and test incremental execution against the full suite.`,
    );
  for (const key of checks
    .filter(fail)
    .sort((a, b) => fail(b) - fail(a))
    .slice(0, 2))
    ideas.push(
      `${key.slice(6)} failed ${fail(key)} times. Add a focused regression check and document the expected pattern.`,
    );
  if (agent >= 300 && agent > elapsed * 0.5)
    ideas.push(
      `Implementation took ${agent}s. Map relevant modules and test commands in AGENTS.md.`,
    );
  if (!ideas.length)
    ideas.push("No clear bottleneck yet. Collect more runs before changing the workflow.");
  return `${lines.join("\n\n")}\n\n${ideas.map((i) => `- ${i}`).join("\n")}`;
}
export function interventions(notes: Feedback[]) {
  return [
    "### Follow-ups",
    ranked(notes.map((n) => n.kind)),
    `Contributors: ${ranked(notes.map((n) => n.cause))}`,
    `Impact: ${ranked(notes.map((n) => n.effect))}`,
    "### Feedback for the operator",
    ...notes.map((n) =>
      [
        `**${n.issue} · ${n.kind} · ${n.effect}** — ${n.request}`,
        `Evidence: ${n.evidence}`,
        `Why (${n.cause}): ${n.reason}`,
        `Without intervention (estimate): ${n.without}`,
        `Prevention: ${n.prevention}`,
        `Feedback: ${n.coach}`,
      ].join("  \n"),
    ),
  ].join("\n\n");
}
function day(d: Date) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function report(db: Memory, due = false, now = new Date(), folder = join(data, "reports")) {
  const end = new Date(now);
  if (due) {
    if (now.getDay() === 1 && now.getHours() < 9) return;
    end.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    end.setHours(0, 0, 0, 0);
  }
  const start = new Date(end);
  start.setDate(end.getDate() - 7);
  const path = join(folder, due ? `week-${day(start)}.md` : "preview.md");
  if (due && existsSync(path)) return;
  const blocks: string[] = [];
  for (const repo of db.projects(+start, +end)) {
    const { runs, notes } = db.entries(repo, +start, +end);
    blocks.push(`## ${repo}`);
    if (runs.length) blocks.push(recommendations(runs));
    if (notes.length) blocks.push(interventions(notes));
  }
  if (!blocks.length && due) return;
  const body =
    `# Delivery review · ${day(start)} to ${day(end)}\n\n` +
    (blocks.join("\n\n") || "No runs recorded in the last seven days.");
  write(path, `${body}\n`);
  if (due) {
    const msg = `Weekly delivery review ready in ~/.local/share/harness/reports/week-${day(start)}.md`;
    if (process.platform === "darwin")
      probe("osascript", ["-e", `display notification "${msg}" with title "Harness"`]);
    else if (which("notify-send")) probe("notify-send", ["Harness", msg]);
  }
  return due ? path : body;
}
