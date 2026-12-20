import { constants, copyFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { execaSync } from "execa";
import { z } from "zod";

// The public task covers up to three in-flight writes. Assess four after delivery.
function suite(repo: string, name: string, count: number) {
  const test = `extra-${name}.test.ts`;
  const path = join(repo, test);
  copyFileSync(join(import.meta.dirname, `../evals/${name}.ts`), path, constants.COPYFILE_EXCL);
  try {
    const result = execaSync("node_modules/.bin/vitest", ["run", test, "--reporter=json"], {
      cwd: repo,
      reject: false,
      timeout: 60000,
    });
    if (!result.stdout) throw Error(result.stderr.slice(-500));
    const stats = z
      .object({ numPassedTests: z.number(), numTotalTests: z.literal(count) })
      .parse(JSON.parse(result.stdout));
    return {
      passed: stats.numPassedTests,
      total: stats.numTotalTests,
      ok: !result.failed && stats.numPassedTests === stats.numTotalTests,
    };
  } finally {
    unlinkSync(path);
  }
}

export function score(repo: string) {
  const overlap = suite(repo, "overlap", 384);
  const refresh = suite(repo, "refresh", 1);
  return { overlap, refresh, ok: overlap.ok && refresh.ok };
}

if (process.argv[1] === import.meta.filename) {
  const repo = process.argv[2];
  if (!repo) throw Error("Pass the prepared React challenge checkout.");
  const result = score(repo);
  console.log(result);
  if (!result.refresh.ok)
    console.error(
      "Regression: a failed optimistic rename replaced a newer server response after refetch. Keep the fresh value.",
    );
  if (!result.overlap.ok)
    console.error("Regression: overlapping writes lost the newest surviving title.");
  if (!result.ok) process.exitCode = 1;
}
