import { existsSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import { classify, excerpt } from "../src/delivery/ci.js";
import { git, issueId, output, probe, save, text, write } from "../src/runtime.js";
import { cli, sandbox, shim } from "./sandbox.js";

sandbox();
const branch = "codex/eng-12";
const issue = "ENG-12";
const checks = ["typecheck", "lint", "test"];
const steps = () => text("../calls").trim().split("\n");
const published = () => git("ls-remote", "--heads", "origin", branch);
const run = (...options: string[]) => output(cli, ["run", issue, ...options]);
const check = (conclusion: string) => ({ __typename: "CheckRun", status: "COMPLETED", conclusion });

beforeEach(() => {
  save(".harness.json", { checks: Object.fromEntries(checks.map((s) => [s, ["gate", s]])) });
  git("add", ".");
  git("commit", "-qm", "initial");
  git("clone", "-q", "--bare", ".", "../origin.git");
  git("remote", "add", "origin", join(process.cwd(), "../origin.git"));
  vi.stubEnv("FAIL_GATE", "");
  shim("gate", 'echo "$1" >> "$HOME/calls"\ntest "$1" != "$FAIL_GATE"');
  shim(
    "codex",
    `exec node - "$@" <<'JS'
const fs=require("node:fs");
const flag=name=>process.argv[process.argv.indexOf(name)+1];
const fields=JSON.parse(fs.readFileSync(flag("--output-schema"))).required;
const result={work:process.env.WORK||"general",newTests:process.env.ADD_TESTS==="1",verdict:"PASS",findings:"",scope:{onlyFiles:process.env.ADD_TESTS&&!process.env.ONLY_FILE ? [] : [process.env.ONLY_FILE||"code.ts"],restrictions:"Only code.ts"},criteria:[{id:"AC-1",kind:"vitest",name:"handles retry",expect:"Keep the edit"}],blocker:"",issue:"ENG-12",branch:"codex/eng-12",acceptance:"Test",plan:"Fix",title:"Fix",body:"Fix ENG-12",lesson:"Use the fixture",commit:"Fix bug"};
const stage=fields.includes("verdict")?"review":!fields.includes("commit")?"analysis":process.env.ADD_TESTS&&fs.existsSync("code.ts")?"tests":"implementation";
fs.appendFileSync("../agents",JSON.stringify({stage,model:flag("-m"),sandbox:flag("-s"),effort:process.argv.find(s=>s.startsWith("model_reasoning_effort="))})+"\\n");
if(fields.includes("commit")) fs.appendFileSync(stage==="tests"?(process.env.TEST_PATH||"code.test.ts"):"code.ts","// edit\\n");
else if(flag("-s")!=="read-only") process.exit(1);
fs.writeFileSync(flag("-o"),JSON.stringify(Object.fromEntries(fields.map(k=>[k,result[k]]))));
console.log(JSON.stringify({type:"turn.completed",usage:{input_tokens:130}}));
JS`,
  );
  shim("gh", 'if [ "$1" = auth ]; then exit 0; fi; exit 1');
});

async function deliver(poll: (i: number) => string[]) {
  const runtime = await import("../src/runtime.js");
  const ci = await import("../src/delivery/ci.js");
  const { Memory, repository } = await import("../src/insights/memory.js");
  const { Delivery } = await import("../src/delivery/pipeline.js");
  let calls = 0;
  const publications: string[][] = [];
  vi.spyOn(runtime, "output").mockImplementation((cmd, args, cwd) => {
    if (cmd !== "gh") return output(cmd, args, cwd);
    if (args[0] === "auth") return "";
    if (args[1] === "create") {
      publications.push(args);
      return "https://github.com/test/repo/pull/42";
    }
    const statuses = poll(++calls);
    return JSON.stringify({
      state: "OPEN",
      headRefName: branch,
      headRefOid: ci.fetchHead(branch),
      statusCheckRollup: statuses.map(check),
    });
  });
  const watch = ci.monitor;
  vi.spyOn(ci, "monitor").mockImplementation((pr, ref, repair, notify) =>
    watch(pr, ref, repair, notify, { interval: 0, timeout: 15000 }),
  );
  const db = new Memory();
  try {
    await new Delivery(issue, db).run();
    return { calls, publications, row: db.entries(repository()).runs[0] };
  } finally {
    db.close();
  }
}
function peerPush() {
  git("clone", "-q", "-b", branch, "../origin.git", "../peer");
  write("../peer/other.txt", "peer edit");
  git("-C", "../peer", "add", ".");
  git("-C", "../peer", "commit", "-qm", "peer update");
  git("-C", "../peer", "push", "origin", branch);
}
it("accepts Linear IDs and URLs only", () => {
  expect(issueId("https://linear.app/team/issue/eng-12/task")).toBe(issue);
  expect(() => issueId("ENG-12;echo hello")).toThrow();
});
it("deduplicates errors within a fixed budget", () => {
  expect(excerpt("noise\nerror 1\nerror 1")).toBe("error 1");
  expect(excerpt("a".repeat(9000))).toHaveLength(2400);
});
it("waits for pending, cancelled, skipped-only and missing checks", () => {
  for (const group of [
    [],
    [check("SKIPPED")],
    [check("CANCELLED")],
    [check("FAILURE"), { state: "PENDING" }],
  ])
    expect(classify(group)).toBeNull();
  expect(classify([{ state: "SUCCESS" }, check("NEUTRAL")])).toEqual([]);
});
it("batches failures, rechecks once and publishes a draft without a reviewer", async () => {
  const { calls, publications, row } = await deliver((i) =>
    i === 1 ? ["FAILURE", "RUNNING"] : i < 5 ? ["FAILURE", "FAILURE"] : ["SUCCESS"],
  );
  expect(calls).toBe(6);
  expect(row).toMatchObject({ status: "green", repairs: 1 });
  expect(publications).toHaveLength(1);
  expect(publications[0]).toContain("--draft");
  expect(publications[0].at(-1)).toContain("skipped");
  expect(steps()).toEqual([...checks, ...checks]);
  expect(git("rev-list", "--count", "origin/main..HEAD")).toBe("2");
  expect(published()).toContain(git("rev-parse", "HEAD"));
});
it("pulls peer commits and watches the new head", async () => {
  const { calls, row } = await deliver((i) => {
    if (i === 2) peerPush();
    return ["SUCCESS"];
  });
  expect(calls).toBe(3);
  expect(row.external_updates).toBe(1);
  expect(text("other.txt")).toBe("peer edit");
  expect(steps()).toEqual(checks);
});
it("saves a concurrent repair and follows the updated PR", async () => {
  await deliver((i) => {
    if (i === 3) peerPush();
    return [i < 6 ? "FAILURE" : "SUCCESS"];
  });
  expect(text("other.txt")).toBe("peer edit");
  expect(git("branch", "--list", "codex/saved-*")).toBeTruthy();
  expect(published()).toContain(git("rev-parse", "HEAD"));
  expect(steps()).toHaveLength(9);
});
it("resumes a clean feature branch after a setup interruption", () => {
  git("switch", "-c", branch);
  expect(run("--local")).toContain("No push");
  expect(git("diff", "--cached", "--name-only")).toBe("code.ts");
});
it("never pushes failed changes and still runs every check", () => {
  vi.stubEnv("FAIL_GATE", "lint");
  expect(probe(cli, ["run", issue]).stderr).toContain("Local checks failed");
  expect(published()).toBe("");
  expect(steps()).toEqual([...checks, ...checks, ...checks]);
});
it("runs a local command reviewer", () => {
  output(cli, ["review", "--command", "gate", "review"]);
  run("--local");
  expect(steps()).toEqual([...checks, "review"]);
  expect(published()).toBe("");
});
it("plans in read-only mode and records usage", () => {
  const logs = run("--plan").split("\n")[0].slice("Run log: ".length);
  expect(text(join(logs, "usage.json"))).toContain("130");
  expect(git("branch", "--show-current")).toBe("main");
  expect(existsSync("code.ts")).toBe(false);
});
it("sends the private instructions and staged diff to Claude", () => {
  write("../review.md", "Check invariants");
  shim(
    "claude",
    `cat > "$HOME/prompt"
echo '{"structured_output":{"verdict":"PASS","findings":""}}'`,
  );
  output(cli, ["review", "--instructions", "../review.md"]);
  run("--local");
  expect(text("../prompt")).toContain("Check invariants");
  expect(text("../prompt")).toContain("code.ts");
});
it("blocks a failed reviewer and allows disabling it", () => {
  output(cli, ["review", "--command", "false"]);
  expect(probe(cli, ["run", issue]).failed).toBe(true);
  expect(published()).toBe("");
  output(cli, ["review", "--off"]);
  expect(text("../.config/harness/config.json")).not.toContain("review");
});
it("preserves dirty files and stages the patch in a separate clone", () => {
  write("notes.txt", "local edits");
  expect(run("--local")).toContain("Local edits preserved");
  expect(git("status", "--porcelain")).toBe("?? notes.txt");
  expect(git("branch", "--show-current")).toBe("main");
});
it("retries a transient CI read without replaying a model call or push", async () => {
  const { calls, publications, row } = await deliver((i) => {
    if (i === 2) throw Error("HTTP 502");
    return ["SUCCESS"];
  });
  expect(calls).toBe(3);
  expect(publications).toHaveLength(1);
  expect(row.repairs).toBe(0);
  expect(steps()).toEqual(checks);
});

it("freezes an agent plan before edits and checks the named result on a fresh run", () => {
  save("package.json", { scripts: { test: "vitest run" } });
  save(".harness.json", { checks: { typecheck: ["gate", "typecheck"], lint: ["gate", "lint"] } });
  git("add", ".");
  git("commit", "-qm", "use vitest");
  git("push", "origin", "main");
  shim(
    "npm",
    `if [ "$1" = "--version" ]; then echo 11.0.0; exit; fi
for arg in "$@"; do case "$arg" in --outputFile.json=*) file="${"${arg#*=}"}";; esac; done
mkdir -p "$(dirname "$file")"
echo '{"success":true,"testResults":[{"assertionResults":[{"fullName":"handles retry","status":"passed"}]}]}' > "$file"`,
  );
  const result = run("--local");
  expect(result).toContain("agent plan): 1/1 verified");
  const logs = result.split("\n")[0].slice("Run log: ".length);
  expect(JSON.parse(text(join(logs, "usage.json")))).toHaveLength(2);
  expect(JSON.parse(text(join(logs, "acceptance.json"))).tree).toEqual(git("write-tree"));
  expect(output(cli, ["verify", issue])).toContain("1/1 verified");
  expect(published()).toBe("");
});
it("withholds a patch when all commands pass but the named test is missing", () => {
  save(".harness/acceptance/ENG-12.json", [
    { id: "AC-1", kind: "vitest", name: "missing", expect: "Show success" },
  ]);
  git("add", ".");
  git("commit", "-qm", "require evidence");
  git("push", "origin", "main");
  expect(probe(cli, ["run", issue]).stderr).toContain("Local checks failed");
  expect(published()).toBe("");
});
it("rejects edits outside the frozen ticket scope before running project checks", () => {
  vi.stubEnv("ONLY_FILE", "other.ts");
  save("package.json", { scripts: { test: "vitest run" } });
  save(".harness.json", { checks: { typecheck: ["gate", "typecheck"], lint: ["gate", "lint"] } });
  git("add", ".");
  git("commit", "-qm", "scope");
  git("push", "origin", "main");
  expect(probe(cli, ["run", issue]).stderr).toContain("Local checks failed");
  expect(existsSync("../calls")).toBe(false);
  expect(published()).toBe("");
});

it("keeps a cache failure on the logic route through escalation", () => {
  vi.stubEnv("WORK", "logic");
  vi.stubEnv("FAIL_GATE", "lint");
  output(cli, ["models", "logicRepair", "retry-cache", "medium"]);
  output(cli, ["models", "logicEscalation", "last-cache", "high"]);
  expect(probe(cli, ["run", issue]).failed).toBe(true);
  expect(
    agents()
      .slice(2)
      .map((row) => row.model),
  ).toEqual(["retry-cache", "last-cache"]);
  expect(published()).toBe("");
});
it("respects file limits even when the planner asks for a test worker", () => {
  vi.stubEnv("ONLY_FILE", "code.ts");
  vi.stubEnv("ADD_TESTS", "1");
  run("--local");
  expect(agents().map((a) => a.stage)).toEqual(["analysis", "implementation"]);
});
function agents() {
  return text("../agents")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
}
it("routes planning, code, tests and optional Codex review with isolated permissions", () => {
  vi.stubEnv("WORK", "form");
  vi.stubEnv("ADD_TESTS", "1");
  output(cli, ["review", "--codex"]);
  for (const name of ["analysis", "form", "tests", "review"])
    output(cli, ["models", name, "fixture-" + name, "high"]);
  const result = run("--local");
  const logs = result.split("\n")[0].slice("Run log: ".length);
  const rows = JSON.parse(text(join(logs, "usage.json")));
  expect(rows.map((row: { stage: string }) => row.stage)).toEqual([
    "analysis",
    "form",
    "tests",
    "review",
  ]);
  expect(agents().map(({ model, effort, sandbox }) => [model, effort, sandbox])).toEqual(
    ["analysis", "form", "tests", "review"].map((stage, i) => [
      "fixture-" + stage,
      'model_reasoning_effort="high"',
      i === 0 || i === 3 ? "read-only" : "workspace-write",
    ]),
  );
  expect(git("diff", "--cached", "--name-only").split("\n").sort()).toEqual([
    "code.test.ts",
    "code.ts",
  ]);
  expect(published()).toBe("");
}, 15000);
it("rejects production edits by the dedicated test worker", () => {
  vi.stubEnv("ADD_TESTS", "1");
  vi.stubEnv("TEST_PATH", "src.ts");
  expect(probe(cli, ["run", issue]).stderr).toContain("test-only patch");
  expect(published()).toBe("");
});
it("uses the test profile once for a test-only request", () => {
  vi.stubEnv("WORK", "tests");
  output(cli, ["models", "tests", "fixture-tests", "low"]);
  run("--local");
  expect(agents()).toHaveLength(2);
  expect(agents()[1].model).toBe("fixture-tests");
});
it("uses repair on the second attempt and escalation on the third", () => {
  vi.stubEnv("FAIL_GATE", "lint");
  output(cli, ["models", "repair", "first-repair", "medium"]);
  output(cli, ["models", "escalation", "second-repair", "high"]);
  expect(probe(cli, ["run", issue]).failed).toBe(true);
  expect(
    agents()
      .slice(2)
      .map((row) => row.model),
  ).toEqual(["first-repair", "second-repair"]);
  expect(published()).toBe("");
});
it("starts a CI repair with the repair profile and preserves the plan", async () => {
  output(cli, ["models", "repair", "ci-fix", "high"]);
  await deliver((i) => (i < 4 ? ["FAILURE"] : ["SUCCESS"]));
  expect(agents().filter((a) => a.stage === "analysis")).toHaveLength(1);
  expect(agents().at(-1).model).toBe("ci-fix");
});
