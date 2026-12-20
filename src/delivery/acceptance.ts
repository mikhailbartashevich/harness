import { existsSync, realpathSync, statSync } from "node:fs";
import { join, resolve, relative } from "node:path";
import { z } from "zod";
import { repository } from "../insights/memory.js";
import { checked, data, hash, home, readJson, save, text } from "../runtime.js";
import { type Checks, enter, prepare } from "../setup/project.js";
import { manifest } from "../setup/toolchain.js";

const line = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .regex(/^[^\r\n]+$/);
export const criteria = z
  .array(
    z.strictObject({
      id: z.string().regex(/^AC-[1-9]\d*$/),
      expect: line,
      kind: z.enum(["vitest", "story", "manual"]),
      name: line,
    }),
  )
  .min(1)
  .max(64);
type Criteria = z.infer<typeof criteria>;
export const scope = z.strictObject({ onlyFiles: z.array(line), restrictions: line });
export type Scope = z.infer<typeof scope>;
export function checkScope(files: string[], allowed: string[]) {
  if (!allowed.length) return "";
  const outside = files.filter((path) => path && !allowed.includes(path));
  return outside.length
    ? "Out-of-scope edits. Revert only your changes to " + outside.join(", ")
    : "";
}
const results = z.object({
  success: z.literal(true),
  testResults: z.array(
    z.object({
      assertionResults: z.array(z.object({ fullName: z.string(), status: z.string() })),
    }),
  ),
});

function stamp(file: string) {
  if (!existsSync(file)) return "";
  if (realpathSync(file) !== resolve(file)) throw Error("Expected a local evidence file");
  const s = statSync(file, { bigint: true });
  if (!s.isFile()) throw Error("Expected a regular evidence file");
  return [s.ino, s.size, s.mtimeNs, s.ctimeNs].join("-");
}

// Only the check that owns a report can supply evidence for it.
export class Acceptance {
  private readonly path: string;
  private readonly original: string;
  private readonly cache: string;
  private rows: Criteria = [];
  private vitest = "artifacts/vitest.json";
  private readonly stories = "artifacts/stories/results.json";
  private reports = new Map<string, unknown>();
  private automatic = false;
  constructor(issue: string) {
    this.path = join(".harness/acceptance", issue + ".json");
    this.original = existsSync(this.path) ? hash(text(this.path)) : "";
    this.cache = join(data, "acceptance", repository(), issue + ".json");
    if (this.original) this.load(readJson(this.path));
  }
  private load(input: unknown) {
    const rows = criteria.parse(input);
    const proofs = rows.filter((r) => r.kind !== "manual").map((r) => [r.kind, r.name].join("/"));
    if (
      new Set(rows.map((r) => r.id)).size !== rows.length ||
      new Set(proofs).size !== proofs.length
    )
      throw Error("Use unique acceptance IDs and separate checks for each behavior");
    this.rows = rows;
  }
  configure(checks: Checks) {
    this.vitest = "artifacts/vitest.json";
    const { scripts } = manifest.parse(readJson("package.json"));
    const [manager, run, script] = checks.test ?? [];
    const command = run === "run" ? scripts[script] : "";
    if (command?.trim() === "vitest run") {
      this.vitest = join(
        realpathSync(home),
        relative(home, data),
        "evidence",
        hash(process.cwd()),
        "vitest.json",
      );
      checks.test.push(
        ...(manager === "npm" ? ["--"] : []),
        "--reporter=default",
        "--reporter=json",
        "--outputFile.json=" + this.vitest,
      );
    }
    return (
      !this.original &&
      (this.vitest !== "artifacts/vitest.json" || !!command?.includes(this.vitest))
    );
  }
  freeze(input: unknown) {
    this.load(input);
    this.automatic = true;
    save(this.cache, this.rows);
  }
  describe() {
    return this.rows.length
      ? "Frozen criteria. Use exact full test names or story flags. Preserve expected behavior and independent references.\n" +
          JSON.stringify(this.rows)
      : "";
  }
  async capture(name: string, run: () => Promise<string>) {
    const file = name === "test" ? this.vitest : name === "storybook" ? this.stories : undefined;
    if (!file || !this.rows.length) return run();
    this.reports.delete(name);
    const before = stamp(file);
    const failure = await run();
    if (!failure && existsSync(file) && stamp(file) !== before) {
      try {
        this.reports.set(name, readJson(file));
      } catch {
        return "Invalid evidence in " + file;
      }
    }
    return failure;
  }
  evaluate() {
    if ((existsSync(this.path) ? hash(text(this.path)) : "") !== this.original)
      throw Error("Acceptance file changed during delivery");
    const parsed = results.safeParse(this.reports.get("test"));
    const tests = parsed.success ? parsed.data.testResults.flatMap((t) => t.assertionResults) : [];
    const flags = z.record(z.string(), z.boolean()).safeParse(this.reports.get("storybook")).data;
    const rows = this.rows.map((r) => {
      const matches = tests.filter((t) => t.fullName.trim() === r.name);
      const ok =
        r.kind === "story"
          ? flags?.[r.name] === true
          : matches.length === 1 && matches[0].status === "passed";
      const status = r.kind === "manual" ? "manual" : ok ? "passed" : "unverified";
      return { ...r, status };
    });
    const missing = rows.filter((r) => r.status === "unverified");
    const passed = rows.filter((r) => r.status === "passed").length;
    const title = rows.length
      ? `Acceptance (${this.automatic ? "agent plan" : "repository"}): ${passed}/${rows.length} verified.`
      : "Acceptance unverified. No criteria mapped.";
    const summary = [
      title,
      ...rows.map((r) => `- ${r.id} [${r.status}] ${r.expect} (${r.kind}: ${r.name})`),
    ].join("\n");
    return {
      rows,
      summary,
      publicSummary: [title, ...rows.map((r) => `- ${r.id} [${r.status}] ${r.kind}`)].join("\n"),
      complete: passed > 0 && passed === rows.length,
      error: missing.length
        ? "Missing fresh evidence:\n" + missing.map((r) => r.id + " " + r.name).join("\n")
        : "",
    };
  }
  restore() {
    if (!this.original && existsSync(this.cache)) {
      this.load(readJson(this.cache));
      this.automatic = true;
    }
  }
}

export async function verify(issue: string) {
  enter();
  const gate = new Acceptance(issue);
  gate.restore();
  const checks = await prepare();
  gate.configure(checks);
  for (const [name, [cmd, ...args]] of Object.entries(checks)) {
    console.log("Checking", name);
    const error = await gate.capture(name, async () => {
      await checked(cmd, args);
      return "";
    });
    if (error) throw Error(error);
  }
  const result = gate.evaluate();
  console.log(result.summary);
  if (!result.complete) throw Error("Ticket acceptance incomplete");
}
