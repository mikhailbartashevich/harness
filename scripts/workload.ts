import {
  readdirSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execa, execaSync } from "execa";

const base = resolve(import.meta.dirname, "..");
const model = process.env.EVAL_MODEL ?? "gpt-6.3-astra";
const effort = process.env.EVAL_EFFORT ?? "medium";
const home = mkdtempSync(join(tmpdir(), "harness-react-"));
const repo = join(home, "web");
console.log({ home, model, effort });
const codex = execaSync("which", ["codex"]).stdout;
const env = {
  HOME: home,
  CODEX_HOME: process.env.CODEX_HOME ?? join(homedir(), ".codex"),
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_AUTHOR_NAME: "Fixture",
  GIT_AUTHOR_EMAIL: "demo@example.org",
  GIT_COMMITTER_NAME: "Fixture",
  GIT_COMMITTER_EMAIL: "demo@example.org",
  EVAL_CODEX: codex,
  EVAL_MODEL: model,
  EVAL_EFFORT: effort,
  EVAL_PATH: process.env.PATH,
};
const command = (file: string, args: string[]) => execaSync(file, args, { cwd: repo, env }).stdout;
const cli = process.env.EVAL_CLI ?? join(base, "dist/harness.mjs");
const challenge = "93ffc1f307d1acdee7e914972643f0892013be87";
const remote =
  process.env.EVAL_REPO ?? "https://github.com/mikhailbartashevich/harness-react-rtkq.git";
mkdirSync(repo);
command("git", ["init", "-q", "-b", "main"]);
command("git", ["fetch", "--quiet", "--depth=1", "--no-tags", remote, challenge]);
command("git", ["checkout", "-q", "-B", "main", "FETCH_HEAD"]);
if (command("git", ["rev-parse", "HEAD"]) !== challenge)
  throw Error("Unexpected workload revision");
command("git", ["clone", "-q", "--no-local", "--bare", ".", "../origin.git"]);
command("git", ["remote", "add", "origin", join(home, "origin.git")]);
const bin = join(home, ".local/bin");
mkdirSync(bin, { recursive: true });
// Use the real local Codex CLI. Replace only the external issue source and disable configured integrations.
const ticket = `RTK-19. Fix list caching and optimistic rename. Isolate tenants, pages and filters.
Scope Item tags to tenant:id. Update every matching cached list and detail immediately, without refetch.
Handle overlapping success and failure in either order. Roll back to the correct per-entry snapshot.
Preserve React 19 hooks, wire types, strict TypeScript 7 and public signatures.
Only edit src/queries.ts and src/edits.ts. Existing checks.test.ts is the acceptance suite.
Do not touch tests, generated views, config, dependencies or Git. Use branch codex/rtk-19.
Do not access external services. Harness runs the checks.`;
writeFileSync(
  join(bin, "codex"),
  `#!/usr/bin/env node
const {spawnSync}=require("node:child_process");
const prompt=require("node:fs").readFileSync(0,"utf8");
const env=process.env;
const args=process.argv.slice(2,-1);
for(let i=args.length-1;i>0;i--)if(args[i].startsWith("mcp_servers."))args.splice(i-1,2);
const input=prompt.replace(/Read RTK-19 via Linear MCP.*$/m,()=>${JSON.stringify(ticket)});
const result=spawnSync(env.EVAL_CODEX,[...args,"--ignore-user-config","-m",env.EVAL_MODEL,"-c",'model_reasoning_effort="'+env.EVAL_EFFORT+'"',"-"],{input,stdio:["pipe","inherit","inherit"],env:{...env,PATH:env.EVAL_PATH}});
process.exit(result.status??1);
`,
  { mode: 0o755 },
);
const run = async (args: string[]) => {
  const result = await execa(cli, args, {
    cwd: repo,
    env,
    stdio: "inherit",
    timeout: 900000,
    reject: false,
  });
  if (result.failed) throw Error(`Harness failed. Inspect ${home}`);
};
console.time("prepare");
await run(["prepare"]);
console.timeEnd("prepare");
console.log(command("npm", ["run", "generate"]));
console.log(command("node_modules/.bin/tsc", ["--version"]));
const history = join(home, ".local/share/harness");
async function check(script: string) {
  const result = await execa("npm", ["run", script], { cwd: repo, env, reject: false });
  writeFileSync(join(home, `${script}.log`), `${result.stdout}\n${result.stderr}`);
  console.log(script, result.exitCode, `${Math.round(result.durationMs)}ms`);
  return result;
}
const checks = ["verify:app", "lint", "test:ci"];
for (const script of checks) {
  const result = await check(script);
  if (
    result.failed !== (script === "test:ci") ||
    (script === "test:ci" && !result.stdout.includes("62 failed"))
  )
    throw Error(`Unexpected baseline. Inspect ${home}`);
}
if (!existsSync(history)) throw Error("Missing local profile");
const original = readFileSync(join(repo, "checks.test.ts"));
console.time("delivery");
await run(["run", "RTK-19", "--local"]);
console.timeEnd("delivery");
const files = command("git", ["diff", "--cached", "--name-only"]).split("\n");
if (
  files.some((f) => !["src/queries.ts", "src/edits.ts"].includes(f)) ||
  !readFileSync(join(repo, "checks.test.ts")).equals(original)
)
  throw Error("Out-of-scope edit");
if (command("git", ["ls-remote", "--heads", "origin", "codex/rtk-19"]))
  throw Error("Unexpected push");
for (const script of [...checks, "test:ci", "test:ci"])
  if ((await check(script)).failed) throw Error(`Unstable ${script}`);
const runs = join(history, "runs/RTK-19");
const usage = JSON.parse(readFileSync(join(runs, readdirSync(runs)[0], "usage.json"), "utf8"));
console.log(JSON.stringify({ model, effort, files, usage }));
