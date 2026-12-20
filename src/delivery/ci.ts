import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { git, id, output, probe } from "../runtime.js";

const check = z
  .object({
    __typename: z.string().optional(),
    status: z.string().optional(),
    conclusion: z.string().nullish(),
    state: z.string().optional(),
    name: z.string().optional(),
    context: z.string().optional(),
    detailsUrl: z.string().nullish(),
    targetUrl: z.string().nullish(),
  })
  .passthrough();
type Check = z.infer<typeof check>;
const info = z.object({
  state: z.string(),
  headRefName: z.string(),
  headRefOid: z.string(),
  statusCheckRollup: z.array(check).nullish(),
});
export function classify(checks: Check[]): Check[] | null {
  const failures: Check[] = [];
  let passed = false;
  for (const item of checks) {
    const run = item.__typename === "CheckRun";
    if (run && item.status !== "COMPLETED") return null;
    const result = run ? item.conclusion : item.state;
    switch (result) {
      case "SUCCESS":
        passed = true;
        break;
      case "SKIPPED":
      case "NEUTRAL":
        break;
      case "FAILURE":
      case "ERROR":
      case "TIMED_OUT":
      case "STARTUP_FAILURE":
        failures.push(item);
        break;
      default:
        return null;
    }
  }
  return passed || failures.length ? failures : null;
}
export function excerpt(log: string, budget = 2400) {
  const unique = [
    ...new Set(
      log
        .split("\n")
        .map((line) => line.replace(/^.*?\t.*?\t[0-9T:.Z-]+ /, "").trim())
        .filter(Boolean),
    ),
  ];
  const errors = unique.filter((l) => /error|fail|expected|exception|assert/i.test(l));
  return (errors.length ? errors : unique).join("\n").slice(-budget);
}
function diagnostics(failures: Check[]) {
  const runs = new Set<string>();
  const parts = failures.map((c) => {
    const url = c.detailsUrl || c.targetUrl || "";
    const match = url.match(/\/actions\/runs\/(\d+)/);
    if (match) runs.add(match[1]);
    return `${c.name || c.context || "check"} ${url}`;
  });
  for (const run of [...runs].slice(0, 5)) {
    const log = probe("gh", ["run", "view", run, "--log-failed"]);
    if (!log.failed) parts.push(excerpt(log.stdout, Math.floor(5000 / runs.size)));
  }
  return parts.join("\n").slice(0, 6000);
}
export function fetchHead(branch: string) {
  git("fetch", "--quiet", "origin", `refs/heads/${branch}`);
  return git("rev-parse", "FETCH_HEAD");
}
type Notify = (message: string) => void;
function synchronize(branch: string, remote: string, notify: Notify) {
  if (git("rev-parse", "HEAD") === remote) return;
  if (git("status", "--porcelain") || git("branch", "--show-current") !== branch)
    throw Error("Local edits or branch change detected. Preserved checkout.");
  if (!probe("git", ["merge-base", "--is-ancestor", "HEAD", remote]).failed)
    git("merge", "--ff-only", remote);
  else {
    const backup = `codex/saved-${git("rev-parse", "--short", "HEAD")}-${id()}`;
    git("branch", "-m", backup);
    git("switch", "-c", branch, remote);
    notify(`Saved previous work in ${backup}`);
  }
  notify(`Pulled ${remote.slice(0, 10)}. Following updated PR.`);
}
function prInfo(pr: string, branch: string) {
  const status = info.parse(
    JSON.parse(
      output("gh", ["pr", "view", pr, "--json", "state,headRefName,headRefOid,statusCheckRollup"]),
    ),
  );
  if (status.state !== "OPEN" || status.headRefName !== branch)
    throw Error("PR closed or source branch changed. No more pushes.");
  return status;
}
// Retry reads only. A network error must never replay a commit, push or model call.
async function retryRead<T>(read: () => T, interval: number, notify: Notify) {
  for (let attempt = 1; ; attempt++) {
    try {
      return read();
    } catch (error) {
      if (
        attempt >= 4 ||
        !(error instanceof Error) ||
        !/timeout|timed out|HTTP 5\d\d|connection (reset|refused)|could not resolve|temporary failure|unexpected EOF/i.test(
          error.message,
        )
      )
        throw error;
      notify(`Retrying remote read (${attempt}/3)`);
      await sleep(interval);
    }
  }
}
export async function monitor(
  pr: string,
  branch: string,
  repair: (errors: string) => Promise<void>,
  notify: Notify,
  { interval = 30000, timeout = 7200000, limit = 2 } = {},
) {
  const deadline = Date.now() + timeout;
  const current = () => retryRead(() => prInfo(pr, branch), interval, notify);
  const fetch = () => retryRead(() => fetchHead(branch), interval, notify);
  let previous = "",
    attempts = 0;
  for (; Date.now() < deadline; await sleep(interval)) {
    const status = await current();
    const sha = status.headRefOid;
    if (sha !== git("rev-parse", "HEAD")) {
      const remote = await fetch();
      synchronize(branch, remote, notify);
      previous = "";
      if (remote !== sha) continue;
    }
    const checks = status.statusCheckRollup ?? [];
    const failures = classify(checks);
    const snapshot = JSON.stringify([sha, checks.map((c) => JSON.stringify(c)).sort()]);
    // Wait for late jobs and every pending check before spending another model turn.
    if (!failures || previous !== snapshot) {
      if (previous !== snapshot) notify(`Watching ${sha.slice(0, 10)} (${checks.length} checks)`);
      previous = snapshot;
      continue;
    }
    previous = "";
    if ((await fetch()) !== sha) continue;
    if (!failures.length) {
      notify(`CI passed ${sha.slice(0, 10)}`);
      return;
    }
    if (attempts >= limit) throw Error(`CI still failing after ${attempts} repair pushes`);
    notify(`Fixing ${failures.length} failed checks`);
    await repair(diagnostics(failures));
    let remote = await fetch();
    if (remote === sha && (await current()).headRefOid === sha) {
      const push = probe("git", ["push", "origin", `HEAD:refs/heads/${branch}`]);
      if (push.failed) {
        remote = await fetch();
        if (remote === sha) throw Error(push.stderr.slice(-1000));
      } else notify(`Published CI repair ${++attempts}/${limit}`);
    }
    if (remote !== sha) synchronize(branch, remote, notify);
  }
  throw Error("CI timeout. No green result confirmed.");
}
