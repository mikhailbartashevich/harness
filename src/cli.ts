import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { Command, Option } from "commander";
import { execa } from "execa";
import { z } from "zod";
import { models, modelArgs, profiles } from "./models.js";
import { verify } from "./delivery/acceptance.js";
import { connect, remote } from "./delivery/coder.js";
import { Delivery } from "./delivery/pipeline.js";
import { assess, Memory, repository } from "./insights/memory.js";
import { report } from "./insights/weekly.js";
import { data, home, issueId, reviewSchema, root, text, updateConfig } from "./runtime.js";
import { doctor } from "./setup/doctor.js";
import { install } from "./setup/install.js";
import { enter, selectProject } from "./setup/project.js";

process.umask(0o077);
process.env.PATH = [
  join(home, ".local/bin"),
  process.env.PATH,
  "/opt/homebrew/bin",
  "/usr/local/bin",
].join(":");
let db: Memory | undefined;
function memory() {
  db ??= new Memory();
  return db;
}
const cli = new Command()
  .name("harness")
  .description("Deliver a Linear issue locally or in a Coder workspace.")
  .addHelpText("after", "Start with harness configure. Preview with harness run ENG-123 --plan.");
cli.hook("preAction", (_, command) => {
  if (["install", "weekly"].includes(command.name()) || !existsSync(data)) return;
  try {
    report(memory(), true);
  } catch {
    console.error("Weekly review unavailable. Run harness weekly for details.");
  }
});
cli.command("install <mode>", { hidden: true }).action((mode: string) => {
  install(mode === "workspace");
  memory();
});
cli
  .command("configure")
  .description("Ask Codex to guide setup")
  .action(async () => {
    await execa(
      "codex",
      [
        ...modelArgs(profiles().setup),
        "Read docs/setup.md. Inspect, install and verify everything you can. Ask only for missing choices or sign-in.",
      ],
      {
        cwd: root,
        stdio: "inherit",
        env: { HARNESS_START_DIR: process.env.HARNESS_START_DIR ?? process.cwd() },
      },
    );
  });
cli.command("doctor").description("Inspect tools and sign-in state").action(doctor);
cli
  .command("models [stage] [model] [effort]")
  .description("Show or override Codex profiles for this machine")
  .option("--reset", "Restore the measured default for one stage")
  .action((stage, model, effort, opts) => models(stage, model, effort, opts.reset));
cli
  .command("verify <issue>")
  .description("Run checks and verify every mapped criterion")
  .action((ticket: string) => verify(issueId(ticket)));
cli
  .command("prepare [path]")
  .description("Prepare and remember a project")
  .action((path = ".") => selectProject(path));
cli
  .command("review")
  .description("Select a review package")
  .addOption(new Option("--instructions <file>").conflicts(["command", "off"]))
  .addOption(new Option("--command <args...>").conflicts("off"))
  .addOption(new Option("--off").conflicts("codex"))
  .addOption(
    new Option("--codex", "Use the built-in read-only reviewer").conflicts([
      "instructions",
      "command",
      "off",
    ]),
  )
  .action((opts: { instructions?: string; command?: string[]; off?: boolean; codex?: boolean }) => {
    if (opts.codex) return updateConfig({ review: { codex: true } });
    if (opts.off) return updateConfig({ review: undefined });
    if (opts.instructions) {
      const path = resolve(opts.instructions.replace(/^~\//, `${home}/`));
      if (!text(path).trim()) throw Error("Select a non-empty review instructions file");
      return updateConfig({ review: { instructions: path } });
    }
    if (!opts.command) throw Error("Select --instructions, --command or --off");
    updateConfig({ review: reviewSchema.parse(opts) });
  });
cli
  .command("run <issue>")
  .description("Implement, open a draft PR and follow CI")
  .addOption(new Option("--plan", "Analyze only").conflicts("local"))
  .option("--local", "Leave a checked patch staged")
  .action(async (ticket: string, opts: { plan?: boolean; local?: boolean }) => {
    const delivery = new Delivery(issueId(ticket), memory());
    console.log("Run log:", delivery.logs);
    await delivery.run(opts);
  });
cli
  .command("connect <workspace> <repo>")
  .description("Install in a Coder workspace")
  .option("--extend <duration>", "Request extra runtime for each night job, e.g. 8h")
  .action((workspace: string, repo: string, opts: { extend?: string }) =>
    connect(workspace, repo, opts.extend),
  );
for (const action of ["night", "status"] as const) {
  cli
    .command(`${action} <issue>`)
    .description(action === "night" ? "Start a detached Coder run" : "Read a night log")
    .action((ticket: string) => remote(action, ticket));
}
cli
  .command("memory")
  .description("Show bounded project context")
  .action(() => {
    enter();
    console.log(memory().recall(repository()) || "No verified lessons yet.");
  });
cli
  .command("feedback <issue>")
  .description("Record structured feedback from stdin")
  .action((ticket: string) => {
    enter();
    const row = assess(issueId(ticket), JSON.parse(text(0)));
    memory().add(repository(), row);
    console.log(row.coach);
  });
cli
  .command("weekly")
  .description("Preview the last seven days")
  .addOption(new Option("--due").hideHelp())
  .action((opts: { due?: boolean }) => {
    const result = report(memory(), opts.due);
    if (result) console.log(result);
  });
try {
  await cli.parseAsync();
} catch (error) {
  console.error(
    error instanceof z.ZodError
      ? z.prettifyError(error)
      : error instanceof Error
        ? error.message
        : "Command failed",
  );
  process.exitCode = 1;
} finally {
  db?.close();
}
