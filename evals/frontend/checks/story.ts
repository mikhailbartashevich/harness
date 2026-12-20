import { existsSync, mkdirSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { execaSync } from "execa";
import { cases, read, record } from "./common.ts";

if (!process.env.EVAL_DEMO) throw Error("Set EVAL_DEMO to a prepared demo checkout");
const cwd = resolve(process.env.EVAL_DEMO);
const options = { cwd, env: { COMPARE_STORIES: "1", STORYBOOK_DISABLE_TELEMETRY: "1" } };
const parent = join(cwd, "src/variants");
mkdirSync(parent, { recursive: true });
const entries = [];
try {
  for (const dir of cases("story")) {
    if (!process.env.RESCORE && existsSync(join(dir, "result.json"))) continue;
    const folder = mkdtempSync(join(parent, "trial-"));
    writeFileSync(
      join(folder, "ViewSwitch.ts"),
      'export {default,ViewSwitch} from "../../ViewSwitch";',
    );
    writeFileSync(join(folder, "Case.stories.tsx"), read(join(dir, "solution.tsx")));
    writeFileSync(
      join(folder, "tsconfig.json"),
      JSON.stringify({ extends: "../../../tsconfig.app.json", include: ["Case.stories.tsx"] }),
    );
    const check = execaSync("node_modules/.bin/tsc", ["-p", folder], { cwd, reject: false });
    writeFileSync(join(dir, "typecheck.log"), check.stdout + check.stderr);
    entries.push({ dir, folder, types: !check.failed });
  }
  execaSync("npm", ["run", "build-storybook"], { ...options, stdio: "inherit" });
  execaSync(process.execPath, ["scripts/check-stories.ts"], {
    ...options,
    stdio: "inherit",
    timeout: 150000,
  });
  const results = JSON.parse(read(join(cwd, "artifacts/stories/variants.json")));
  for (const { dir, folder, types } of entries) {
    const { pixels, ...checks } = results[folder.split("/").at(-1)!] ?? { render: false };
    record(dir, {
      types,
      checks,
      pixels,
      ok: types && pixels === 0 && Object.values(checks).every(Boolean),
    });
  }
} finally {
  for (const { folder } of entries) rmSync(folder, { recursive: true, force: true });
}
