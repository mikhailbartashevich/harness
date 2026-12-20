import { existsSync, mkdirSync, writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { execa } from "execa";
import { cases, prepare, read, record, root } from "./common.ts";

const changes = {
  reference: ["", ""],
  load: ["Directory unavailable", "No results"],
  blank: ['"Required"', '"Invalid"'],
  pending: [/isSubmitting\s*\|\|\s*conflict/, "conflict"],
  success: ["Saved {", "Updated {"],
  conflict: [/isSubmitting\s*\|\|\s*conflict/, "isSubmitting"],
  retain: ["setConflict(true)", "(reset(),setConflict(true))"],
  retry: [/isSubmitting\s*\|\|\s*conflict/, "isSubmitting||conflict||!!errors.name"],
  focus: [/shouldFocus:\s*true/, "shouldFocus:false"],
  echo: ["state: result.data", "state: {name}"],
} as const;
const app = read(join(root, "fixtures/AppRoutes.tsx"));
const api = read(join(root, "generated/Api.ts"));
for (const dir of [...cases("route"), ...cases("contrast")]) {
  if (existsSync(join(dir, "result.json")) && !process.env.RESCORE) continue;
  const { source, types } = prepare(dir, ["solution.tsx"]);
  const forbidden =
    /node:|child_process|process\.|eval\(|require\(|import\(|globalThis\.fetch|vi\.mock\(/;
  if (forbidden.test(source.replaceAll('import("./AppRoutes")', "")))
    throw Error("Review generated test before execution: " + dir);
  const route =
    ["MemoryRouter", "userEvent", "setupServer", "AppRoutes"].every((word) =>
      source.includes(word),
    ) &&
    /from\s+["']\.\/AppRoutes["']/.test(source) &&
    !/toHaveBeenCalled|expect\((request|body|patch|calls|handler|server\.)/.test(source);
  if (!route) {
    record(dir, { types, route, reference: false, caught: [], detectsEcho: false, ok: false });
    continue;
  }
  for (const [name, [before, after]] of Object.entries(changes)) {
    if (name !== "reference" && app.replace(before, after) === app)
      throw Error("Mutation mismatch: " + name);
    const target = join(dir, name);
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, "AppRoutes.tsx"), app.replace(before, after));
    writeFileSync(join(target, "Api.ts"), api);
    writeFileSync(join(target, "solution.test.tsx"), source);
  }
  const report = join(dir, "tests.json");
  if (existsSync(report)) unlinkSync(report);
  const result = await execa(
    join(root, "node_modules/.bin/vitest"),
    [
      "run",
      "--environment=jsdom",
      "--maxWorkers=3",
      "--reporter=json",
      "--outputFile=tests.json",
      "--testTimeout=3500",
    ],
    { cwd: dir, reject: false, timeout: 60000 },
  );
  if (result.timedOut || !existsSync(join(dir, "tests.json")))
    throw Error(result.stderr.slice(-800));
  const data = JSON.parse(read(join(dir, "tests.json")));
  const passed: Record<string, boolean> = {};
  for (const test of data.testResults) {
    const name = test.name.split("/").at(-2);
    if (
      !Object.hasOwn(changes, name) ||
      !test.assertionResults.length ||
      !test.assertionResults.every((t: { status: string }) =>
        ["passed", "failed"].includes(t.status),
      )
    )
      throw Error("Incomplete suite: " + name);
    passed[name] = test.assertionResults.every((t: { status: string }) => t.status === "passed");
  }
  if (Object.keys(passed).length !== Object.keys(changes).length)
    throw Error("Incomplete mutation run");
  const caught = passed.reference
    ? Object.keys(passed)
        .filter((k) => k !== "echo" && !passed[k])
        .sort()
    : [];
  record(dir, {
    types,
    route,
    reference: passed.reference,
    caught,
    detectsEcho: passed.reference && !passed.echo,
    ok:
      types &&
      route &&
      passed.reference &&
      caught.length === 8 &&
      (!dir.endsWith(".contrast") || !passed.echo),
  });
}
