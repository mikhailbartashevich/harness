import { mkdirSync, readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execa } from "execa";
import { z } from "zod";

const root = import.meta.dirname;
const tasks = ["design", "legacy", "form", "search", "save", "route", "story", "contrast"];
const selected = process.argv.slice(2);
const models = process.env.EVAL_MATRIX?.split(",") ?? [];
const trial = z.coerce
  .number()
  .int()
  .positive()
  .parse(process.env.EVAL_TRIAL ?? 1);
if (!models.length || [...selected].some((t) => !tasks.includes(t)))
  throw Error("Set EVAL_MATRIX=model:effort and select known tasks");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const source = z.strictObject({ source: z.string() });
async function generate(model: string, effort: string, task: string) {
  const key = [model, effort, ...(trial > 1 ? ["r" + trial] : []), task].join(".");
  if (!/^[a-z0-9.-]+$/.test(key) || !model || !effort) throw Error("Expected model:effort");
  const out = join(root, "artifacts", key);
  if (existsSync(join(out, "solution.tsx"))) return;
  mkdirSync(out, { recursive: true });
  const dir = mkdtempSync(join(tmpdir(), "frontend-"));
  try {
    const schema = join(dir, "schema.json"),
      answer = join(dir, "answer.json");
    writeFileSync(schema, JSON.stringify(z.toJSONSchema(source)));
    const context =
      task === "design"
        ? read("fixtures/kit.tsx")
        : task === "legacy"
          ? read("fixtures/legacy.tsx")
          : task === "form" || task === "story"
            ? ""
            : task === "route" || task === "contrast"
              ? read("fixtures/AppRoutes.tsx")
              : read("fixtures/client.md");
    const input = `Produce a single complete solution.tsx file for React 19.3, strict TypeScript 7.1, automatic JSX, DOM and ES2023. react-hook-form 7.94 is available.
No tools, no file reads, no networking during generation. No extra dependencies. Return only file contents in source.
${task === "contrast" ? read("tasks/route.md") + "\nChoose distinct input and response values so the final UI proves which source it used." : read("tasks/" + task + ".md")}
${context}`;
    const result = await execa(
      "codex",
      [
        "exec",
        "--ephemeral",
        "--ignore-user-config",
        "--skip-git-repo-check",
        "-s",
        "read-only",
        "--json",
        "-m",
        model,
        "-c",
        'model_reasoning_effort="' + effort + '"',
        "-c",
        'model_verbosity="low"',
        "-c",
        'approval_policy="never"',
        "--output-schema",
        schema,
        "-o",
        answer,
        "-",
      ],
      { input, cwd: dir, reject: false, timeout: 360000 },
    );
    if (result.failed) throw Error(result.stderr.slice(-300) || "Codex failed");
    const events = result.stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const usage = events.findLast((event) => event.type === "turn.completed")?.usage;
    if (!usage) throw Error("Missing token usage");
    const code = source.parse(JSON.parse(readFileSync(answer, "utf8"))).source;
    const stats = {
      model,
      effort,
      task,
      trial,
      ms: Math.round(result.durationMs),
      input: usage.input_tokens,
      cached: usage.cached_input_tokens ?? 0,
      output: usage.output_tokens,
      reasoning: usage.reasoning_output_tokens ?? 0,
    };
    writeFileSync(join(out, "usage.json"), JSON.stringify(stats));
    writeFileSync(join(out, "solution.tsx"), code);
    console.log(JSON.stringify(stats));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const queue = (selected.length ? selected : tasks).flatMap((task) =>
  models.map((spec) => ({ task, spec })),
);
async function worker() {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [model, effort] = next.spec.split(":");
    try {
      await generate(model, effort, next.task);
    } catch (e) {
      console.error(next, e instanceof Error ? e.message : "Generation failed");
      process.exitCode = 1;
    }
  }
}
await Promise.all(
  Array.from(
    {
      length: z.coerce
        .number()
        .int()
        .min(1)
        .max(10)
        .parse(process.env.EVAL_WORKERS ?? 2),
    },
    worker,
  ),
);
