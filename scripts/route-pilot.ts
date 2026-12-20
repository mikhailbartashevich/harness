import {
  copyFileSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execaSync } from "execa";

const root = resolve(import.meta.dirname, "..");
const frontend = join(root, "evals/frontend");
const home = mkdtempSync(join(tmpdir(), "route-pilot-"));
const cwd = join(home, "app"),
  bin = join(home, ".local/bin");
mkdirSync(cwd);
mkdirSync(bin, { recursive: true });
console.log("Pilot", home);
const who = { GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "demo@example.org" };
const env = {
  ...who,
  GIT_COMMITTER_NAME: who.GIT_AUTHOR_NAME,
  GIT_COMMITTER_EMAIL: who.GIT_AUTHOR_EMAIL,
  HOME: home,
  GIT_CONFIG_GLOBAL: "/dev/null",
  CODEX_HOME: process.env.CODEX_HOME ?? join(homedir(), ".codex"),
  EVAL_CODEX: execaSync("which", ["codex"]).stdout,
  EVAL_PATH: process.env.PATH,
};
const git = (...args: string[]) => execaSync("git", args, { cwd, env }).stdout;
const cli = (...args: string[]) =>
  execaSync(join(root, "dist/harness.mjs"), args, { cwd, env, stdio: "inherit", timeout: 1200000 });
const file = (name: string, value: string) => writeFileSync(join(cwd, name), value);
const read = (path: string) => readFileSync(path, "utf8");
const app = read(join(frontend, "fixtures/AppRoutes.tsx"));
file(
  "AppRoutes.tsx",
  app
    .replace("state: result.data", "state: {name}")
    .replace("isSubmitting || conflict", "conflict"),
);
file(".gitignore", "node_modules\nartifacts/\n");
symlinkSync(join(frontend, "node_modules"), join(cwd, "node_modules"), "dir");
copyFileSync(join(frontend, "generated/Api.ts"), join(cwd, "Api.ts"));
file(
  "tsconfig.json",
  JSON.stringify({
    compilerOptions: {
      strict: true,
      jsx: "react-jsx",
      target: "ES2024",
      module: "ESNext",
      moduleResolution: "bundler",
      skipLibCheck: true,
      noEmit: true,
    },
  }),
);
file(
  "package.json",
  JSON.stringify({
    private: true,
    type: "module",
    scripts: {
      test: "vitest run --environment=jsdom --reporter=default --reporter=json --outputFile.json=artifacts/vitest.json",
    },
  }),
);
file(
  ".harness.json",
  JSON.stringify({
    checks: {
      typecheck: [join(root, "node_modules/.bin/tsc"), "-p", "."],
      lint: [
        join(root, "node_modules/.bin/oxlint"),
        "--deny-warnings",
        "--ignore-pattern",
        "Api.ts",
        ".",
      ],
    },
  }),
);
git("init", "-q", "-b", "main");
git("add", ".");
git("commit", "-qm", "Faulty editor");
git("clone", "--bare", "-q", ".", "../base.git");
git("remote", "add", "origin", join(home, "base.git"));
const ticket = `UI-51. Repair the existing member form in AppRoutes.tsx. During a save disable Save until PATCH completes. On success the destination heading must use the returned name, even if different from the typed name.
Also add two new independent Vitest integration tests in AppRoutes.test.tsx. Use the actual MemoryRouter route starting at /members, MSW GET and PATCH, userEvent, RTL. Assert only UI states. Use a deferred response in the pending case. Never access external services or run Git writes. Only edit AppRoutes.tsx and AppRoutes.test.tsx. Use branch codex/ui-51.`;
writeFileSync(
  join(bin, "codex"),
  `#!/usr/bin/env node
const input=require("node:fs").readFileSync(0,"utf8").replace(/Read UI-51 via Linear MCP.*$/m,()=>${JSON.stringify(ticket)});
const args=process.argv.slice(2,-1);
for(let i=args.length-1;i>0;i--)if(args[i].startsWith("mcp_servers.")){args.splice(i-1,2);i--;}
const r=require("node:child_process").spawnSync(process.env.EVAL_CODEX,[...args,"--ignore-user-config","-"],{input,stdio:["pipe","inherit","inherit"],env:{...process.env,PATH:process.env.EVAL_PATH}});
process.exit(r.status??1);
`,
  { mode: 0o755 },
);
cli("review", "--codex");
const start = Date.now();
cli("run", "UI-51", "--local");
const ms = Date.now() - start;
const runs = join(home, ".local/share/harness/runs/UI-51");
const logs = join(runs, readdirSync(runs)[0]);
const calls = JSON.parse(read(join(logs, "usage.json")));
const { complete } = JSON.parse(read(join(logs, "acceptance.json")));
const names = git("diff", "--cached", "--name-only").split("\n");
if (
  names.join(",") !== "AppRoutes.test.tsx,AppRoutes.tsx" ||
  git("ls-remote", "--heads", "origin", "codex/ui-51")
)
  throw Error("Unexpected patch or push");
const original = read(join(cwd, "AppRoutes.tsx"));
const run = () =>
  execaSync("node_modules/.bin/vitest", ["run", "--environment=jsdom", "--reporter=json"], {
    cwd,
    env,
    reject: false,
    timeout: 60000,
  });
const patched = run();
if (patched.failed) throw Error("Patched app failed its tests");
const faults: string[] = [];
try {
  file("AppRoutes.tsx", app);
  const reference = run();
  const tests = JSON.parse(reference.stdout).numPassedTests;
  if (reference.failed || tests < 2) throw Error("No valid reference pass");

  for (const [name, before, after] of [
    ["pending", "isSubmitting || conflict", "conflict"],
    ["echo", "state: result.data", "state: {name}"],
  ]) {
    file("AppRoutes.tsx", app.replace(before, after));
    const result = run();
    if (result.failed && JSON.parse(result.stdout).numFailedTests > 0) faults.push(name);
  }
  console.log(JSON.stringify({ ms, calls, complete, tests, faults }));
  if (!complete || faults.length !== 2) process.exitCode = 1;
} finally {
  file("AppRoutes.tsx", original);
}
