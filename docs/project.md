# Project configuration

The agent runs `harness prepare PATH` for the selected project. It checks
numeric Node pins, detects npm, pnpm, Yarn and Bun from `packageManager` or
lockfiles and installs missing tools under the Harness data directory.
It uses frozen installs when a lockfile is present. If scripts are ambiguous,
a read-only setup agent selects from existing package scripts. Its decisions
are cached until the project configuration changes.
It looks for typecheck and lint scripts. It can use the local TypeScript
compiler with `--noEmit`. It runs `test:ci` or `test` when available.
For custom checks, use an optional project-root `.harness.json`. An explicit
`prepare` command overrides automatic dependency installation.

```json
{
  "base": "main",
  "branch": "feature/{issue}",
  "prepare": ["pnpm", "install", "--frozen-lockfile"],
  "checks": {
    "typecheck": ["pnpm", "run", "typecheck"],
    "lint": ["pnpm", "run", "lint"],
    "test": ["pnpm", "run", "test:ci"],
    "build": ["pnpm", "run", "build"]
  }
}
```

Each command is an argument array. Use the same non-interactive checks as CI.
The runner executes repository scripts, Git hooks and review commands with
your account permissions. Use a trusted checkout and limited credentials.
Use a dedicated workspace for unattended runs. Avoid unrelated edits during a run.

## Delivery rules

The current repository takes precedence over the saved default. Each delivery
checks the project toolchain and installs missing dependencies. Uncommitted
work stays in place. Harness creates a separate local clone for that run and
prints its location. It works from the remote base branch.

1. Codex reads Linear, relevant Figma designs and repo rules. See [ticket acceptance](acceptance.md) for read-only planning and evidence rules.
2. Harness checks the staged patch, TypeScript, lint, available tests and `test:stories` or `test:storybook`.
3. The selected reviewer checks the patch. Without a reviewer, the PR records that review was skipped.
4. Harness commits the checked tree and pushes once. It uses the project PR template and default branch.
5. The runner waits for two complete CI snapshots 30 seconds apart. It groups failures into one repair.
   It reruns all local checks before each push. It never force-pushes or merges the PR.

If a teammate pushes, the runner fetches the new head and follows its checks.
If the histories diverge, it saves the old tip on a local branch. It repairs the
new head only if the failure persists.

## Token use and retry limits

- The [model table](models.md) sets each Codex stage. A read-only planner selects the work type. A separate worker writes tests only if the plan requires them and the scope allows it.
- Git, local checks, CI polling and Coder dispatch use no model calls.
- Each repair gets a short task summary and up to 6,000 characters of feedback.
  The runner drops repeated diagnostic lines. It disables Linear and Figma on retries.
- Claude reviews only the staged delta when a review skill is configured.
- Each patch gets three local attempts. A repeated failed tree stops the loop.
  CI allows two repair pushes and a two-hour watch window. Empty, skipped-only
  or cancelled checks do not count as a pass. Review draft PR policies if CI never starts.
- See `~/.local/share/harness/runs/ISSUE/RUN/usage.json` for CLI-reported token counts.
  External tools and plugin calls may bill separately. Keep run logs private.

[Back to Harness](../README.md)

## TypeScript and Oxc

Harness recognizes a single unambiguous `tsc --noEmit -p ...` script even with a custom name.
When the project declares Oxfmt and provides its local binary, Harness formats staged JavaScript
and TypeScript changes before checks. It runs the repository lint script when available.
Otherwise it can use local Oxlint, ESLint or Biome. It adds an Oxfmt check when needed.
