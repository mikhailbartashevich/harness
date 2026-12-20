import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { execaSync } from "execa";
import { chromium } from "../frontend/checks/runtime.ts";
import { z } from "zod";
import { batch, out } from "./run.ts";
import { tickets } from "./tickets.ts";
import { fixtures } from "./fixtures.ts";

const record = z.object({
  model: z.string(),
  effort: z.string(),
  stage: z.enum(["analysis", "review", "repair", "audit"]),
  round: z.number(),
  offset: z.number(),
  ms: z.number(),
  input: z.number(),
  cached: z.number(),
  output: z.number(),
  reasoning: z.number(),
  answers: z.record(z.string(), z.unknown()),
});
const calibrate = process.argv.includes("--calibrate");
mkdirSync(out, { recursive: true });
const rows = (calibrate ? [] : readdirSync(out))
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => record.parse(JSON.parse(readFileSync(join(out, f), "utf8"))));
const ticket = z.object({
  category: z.string(),
  only: z.array(z.string()),
  proofs: z.array(z.string()),
});
const same = (a: string[], b: string[]) =>
  JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const expressions: string[] = [];
const probes: { args: string[]; source: string; inputs: unknown[][]; expected: unknown[] }[] = [];
function add(index: number, source: string) {
  const [, params, type, , fixed, inputs] = fixtures[index];
  const args = params.split(",").map((s) => s.split(":")[0].replace("?", ""));
  const ref = Function(...args, "return (" + fixed + ")");
  const expected = inputs.map((values) => ref(...values));
  const expr = source.replaceAll(/[\r\n\u2028\u2029]/g, " ");
  expressions.push(
    "const f" + expressions.length + "=(" + params + "):" + type + " => (" + expr + ");",
  );
  return probes.push({ args, source: expr, inputs, expected }) - 1;
}
for (const [i, [, , , bad, good]] of fixtures.entries()) {
  add(i, good);
  add(i, bad);
}
const scores = rows.map(({ answers, ...stats }) => {
  const { items, valid } = batch(stats.stage, stats.round, stats.offset);
  const cases: {
    id: number;
    ok: boolean;
    probe?: number;
    category?: boolean;
    scope?: boolean;
    proofs?: boolean;
    valid?: boolean;
  }[] = items.map((id, i) => {
    const answer = answers[String(i)];
    if (stats.stage === "analysis") {
      const { category, only, proofs } = ticket.parse(answer);
      const [, route, files, ids] = tickets[id];
      const flags = {
        category: route === category,
        scope: same(files, only),
        proofs: same(ids, proofs),
      };
      return { id, ...flags, ok: Object.values(flags).every(Boolean) };
    }
    if (stats.stage === "review" || stats.stage === "audit")
      return { id, valid: valid(id), ok: answer === (valid(id) ? "PASS" : "FIX") };
    return { id, probe: add(id, z.string().parse(answer)), ok: false };
  });
  return { ...stats, cases };
});
const file = join(out, "check.ts");
writeFileSync(file, expressions.join("\n"));
const tsc = execaSync(
  resolve(import.meta.dirname, "../../node_modules/.bin/tsc"),
  [
    "--ignoreConfig",
    "--strict",
    "--skipLibCheck",
    "--target",
    "es2024",
    "--noEmit",
    "--pretty",
    "false",
    file,
  ],
  { cwd: out, reject: false },
);
const typeErrors = new Set(
  [...tsc.stdout.matchAll(/check.ts\((\d+),/g)].map((m) => Number(m[1]) - 1),
);
if (tsc.failed && !typeErrors.size) throw Error(tsc.stdout.slice(-600) + tsc.stderr.slice(-600));
const browser = await chromium.launch({
  chromiumSandbox: true,
  channel: process.env.STORYBOOK_BROWSER,
});
try {
  const page = await browser.newPage();
  await page.route("**/*", (route) => route.abort());
  const passes = await page.evaluate(
    (probes) =>
      probes.map(({ args, source, inputs, expected }) => {
        try {
          const candidate = Function(...args, '"use strict";return (' + source + ")");
          return inputs.every((values, i) => {
            const snapshot = JSON.stringify(values);
            const actual = candidate(...values);
            if (actual != null && typeof actual === "number" && !Number.isFinite(actual))
              return false;
            return (
              JSON.stringify(actual) === JSON.stringify(expected[i]) &&
              JSON.stringify(values) === snapshot
            );
          });
        } catch {
          return false;
        }
      }),
    probes,
  );
  for (let i = 0; i < fixtures.length; i++) {
    if (!passes[2 * i] || passes[2 * i + 1] || typeErrors.has(2 * i))
      throw Error("Invalid reference or undetected fault " + i);
  }
  for (const row of scores)
    for (const c of row.cases)
      if (c.probe !== undefined) {
        c.ok = passes[c.probe] && !typeErrors.has(c.probe);
      }
} finally {
  await browser.close();
}
if (calibrate)
  console.log("Passed", fixtures.length, "reference repairs and rejected all matched faults.");
else if (!rows.length) throw Error("No batches to score. Run evals/stages/run.ts first.");
const results = scores.map(({ cases, ...stats }) => ({
  ...stats,
  failed: cases.filter((c) => !c.ok).map((c) => c.id),
  ...(stats.stage === "review" || stats.stage === "audit"
    ? { falsePositive: cases.filter((c) => c.valid && !c.ok).length }
    : {}),
  ...(stats.stage === "analysis"
    ? {
        categoryMiss: cases.filter((c) => !c.category).length,
        scopeMiss: cases.filter((c) => !c.scope).length,
        proofMiss: cases.filter((c) => !c.proofs).length,
      }
    : {}),
}));
for (const model of new Set(results.map((r) => r.model)))
  for (const effort of ["medium", "high"]) {
    const subset = results.filter((r) => r.model === model && r.effort === effort);
    console.log(
      model,
      effort,
      ...["analysis", "review", "repair", "audit"].map((stage) => {
        const rows = subset.filter((r) => r.stage === stage);
        return [
          stage,
          rows.length * 10 - rows.reduce((n, r) => n + r.failed.length, 0),
          rows.length * 10,
          Math.round(rows.reduce((n, r) => n + r.ms, 0) / 1000),
        ].join(" ");
      }),
    );
  }
if (!calibrate)
  writeFileSync(
    join(out, "scores.jsonl"),
    results.map((row) => JSON.stringify(row)).join("\n") + "\n",
  );
