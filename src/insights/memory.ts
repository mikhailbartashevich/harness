import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { data, hash, id, probe, readJson } from "../runtime.js";

export function repository() {
  const remote = probe("git", ["remote", "get-url", "origin"]).stdout.trim() || process.cwd();
  const url = new URL(remote.replace(/^git@([^:]+):/, "ssh://$1/"), "file:///");
  const path = decodeURI(url.pathname).replace(/\.git$/, "");
  const name = path
    .split("/")
    .at(-1)
    ?.replace(/[^a-zA-Z0-9._-]/g, "-")
    .slice(0, 48);
  return `${name}-${hash(url.hostname + path).slice(0, 12)}`;
}
export function concise(input: string) {
  const value = input.trim().replace(/\s+/g, " ");
  if (value.includes(String.fromCharCode(27))) return "";
  return /https?:\/\/|password|secret|token[=:]|api[_-]?key|gh[pousr]_|sk-|[\w-]{40,}|@/i.test(
    value,
  )
    ? ""
    : value.slice(0, 200);
}
const note = z.string().transform(concise).pipe(z.string().min(1));
const intervention = z.object({
  kind: z.enum(["clarification", "correction", "manual-fix", "scope-change", "override", "repeat"]),
  cause: z.enum([
    "ticket",
    "repository",
    "agent",
    "tests",
    "environment",
    "user",
    "new-scope",
    "unknown",
  ]),
  effect: z.enum(["helped", "redundant", "harmful", "unknown"]),
  request: note,
  evidence: note,
  reason: note,
  without: note,
  prevention: note,
  coach: note,
});
const base = z.object({ issue: z.string(), finished: z.iso.datetime({ offset: true }) });
const feedback = base.extend(intervention.shape);
const counts = z.record(z.string(), z.number().nonnegative());
const outcome = base.extend({
  status: z.enum(["green", "blocked", "local"]),
  duration: z.number(),
  seconds: counts,
  failures: counts,
  repairs: z.number(),
  lessons: z.array(z.string()),
  summary: z.string(),
  external_updates: z.number().default(0),
});
export type Feedback = z.infer<typeof feedback>;
export type Outcome = z.infer<typeof outcome>;
export function assess(issue: string, value: unknown): Feedback {
  const row = intervention.parse(value);
  const unknown = /^(unknown|none|n\/a)$/i;
  if (unknown.test(row.evidence))
    Object.assign(row, {
      cause: "unknown",
      effect: "unknown",
      without: "Unknown",
      coach: "There is not enough evidence to recommend a change.",
    });
  else if (unknown.test(row.without)) row.effect = "unknown";
  return { ...row, issue, finished: new Date().toISOString() };
}

export class Memory {
  private db: DatabaseSync;
  constructor(folder = data) {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(join(folder, "memory.sqlite"));
    this.db.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY, repo TEXT NOT NULL, kind TEXT NOT NULL,
        finished INTEGER NOT NULL, body TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS recent ON events(repo,kind,finished DESC);
      CREATE INDEX IF NOT EXISTS by_week ON events(finished);`);
    this.importLegacy(join(folder, "memory"));
  }
  close() {
    this.db.close();
  }
  add(repo: string, row: Outcome | Feedback, key = id()) {
    const kind = "status" in row ? "run" : "feedback";
    this.db
      .prepare("INSERT OR IGNORE INTO events VALUES(?,?,?,?,?)")
      .run(key, repo, kind, Date.parse(row.finished), JSON.stringify(row));
  }
  // Old JSON files stay intact. Record the migration in the same transaction as the import.
  private importLegacy(folder: string) {
    if (!existsSync(folder) || this.db.prepare("PRAGMA user_version").get()?.user_version !== 0)
      return;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const repo of readdirSync(folder, { withFileTypes: true })) {
        if (!repo.isDirectory()) continue;
        for (const sub of ["", "feedback"]) {
          const dir = join(folder, repo.name, sub);
          if (!existsSync(dir)) continue;
          for (const file of readdirSync(dir, { withFileTypes: true })) {
            if (!file.isFile() || !file.name.endsWith(".json")) continue;
            const key = join(repo.name, sub, file.name);
            let value: unknown;
            try {
              value = readJson(join(folder, key));
            } catch {
              console.warn("Skipped unreadable record", key);
              continue;
            }
            const parsed = (sub ? feedback : outcome).safeParse(value);
            if (parsed.success) this.add(repo.name, parsed.data, key);
            else console.warn("Skipped invalid record", key);
          }
        }
      }
      this.db.exec("PRAGMA user_version=1; COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  private read<T>(
    schema: z.ZodType<T>,
    repo: string,
    kind: string,
    start: number,
    end: number,
    limit: number,
  ) {
    return this.db
      .prepare(`SELECT body FROM events WHERE repo=? AND kind=? AND finished>=? AND finished<?
      ORDER BY finished DESC,rowid DESC LIMIT ?`)
      .all(repo, kind, start, end, limit)
      .map((r) => schema.parse(JSON.parse(String(r.body))));
  }
  entries(repo: string, start = 0, end = Number.MAX_SAFE_INTEGER, limit = -1) {
    return {
      runs: this.read(outcome, repo, "run", start, end, limit),
      notes: this.read(feedback, repo, "feedback", start, end, limit),
    };
  }
  projects(start: number, end: number) {
    return this.db
      .prepare("SELECT DISTINCT repo FROM events WHERE finished>=? AND finished<? ORDER BY repo")
      .all(start, end)
      .map((r) => String(r.repo));
  }
  recall(repo: string) {
    const { runs, notes } = this.entries(repo, 0, Number.MAX_SAFE_INTEGER, 12);
    const lessons = new Set<string>(),
      replaced = new Set<string>();
    const failures = new Map<string, number>();
    for (const n of notes) {
      if (["correction", "manual-fix"].includes(n.kind)) replaced.add(n.issue);
      if (["agent", "tests", "repository", "ticket", "environment"].includes(n.cause))
        lessons.add(n.prevention);
    }
    for (const r of runs) {
      if (r.status !== "green" || replaced.has(r.issue)) continue;
      for (const fact of r.lessons) if (concise(fact)) lessons.add(concise(fact));
      for (const [key, n] of Object.entries(r.failures))
        failures.set(key, (failures.get(key) ?? 0) + n);
    }
    if (!lessons.size && !failures.size) return "";
    return JSON.stringify({
      recent_lessons: [...lessons].slice(0, 3),
      prior_failed_checks: [...failures].sort((a, b) => b[1] - a[1]).slice(0, 3),
    });
  }
}
export class Metrics {
  private started = performance.now();
  row: Outcome;
  constructor(issue: string) {
    this.row = {
      issue,
      status: "blocked",
      finished: "",
      duration: 0,
      seconds: {},
      failures: {},
      repairs: 0,
      lessons: [],
      summary: "",
      external_updates: 0,
    };
  }
  fail(key: string) {
    this.row.failures[key] = (this.row.failures[key] ?? 0) + 1;
  }
  async measure<T>(key: string, fn: () => Promise<T>) {
    const start = performance.now();
    try {
      return await fn();
    } catch (err) {
      this.fail(key);
      throw err;
    } finally {
      this.row.seconds[key] = (this.row.seconds[key] ?? 0) + (performance.now() - start) / 1000;
    }
  }
  finish() {
    this.row.duration = (performance.now() - this.started) / 1000;
    this.row.finished = new Date().toISOString();
    return this.row;
  }
}
