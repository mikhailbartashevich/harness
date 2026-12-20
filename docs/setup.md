# Set up this machine

Act as the setup agent. Finish the work yourself. Use short English sentences.
Ask only for a choice you cannot infer or an interactive sign-in. Never ask
the user to inspect files, install dependencies, configure PATH or paste secrets.
Do not create a PR or execute a delivery ticket during onboarding.

## Inspect and repair

1. Run `~/.local/bin/harness doctor`. Inspect the current shell, installed tool
   versions, Git identity, CLI authentication and MCP registrations. Check
   plugin status without displaying credentials. Reuse valid installations.
2. If the launcher or a core component is missing, run
   `./setup.sh --non-interactive` from the Harness root. Diagnose errors from the
   first failed command. Consult official installation instructions when
   necessary. Fix the cause and retry. Do not start another setup interview.
3. Complete missing authentication with the native login flows. Use
   `gh auth login`, `gh auth setup-git`, `codex login`, `claude auth login`,
   `codex mcp login linear` and `codex mcp login figma` as applicable.
   Use Claude's `/mcp` to authorize servers. GitHub MCP is optional.
   Let the user handle browser consent and hook trust. Never bypass these steps.
4. Verify TokenEconomizer with the user after hook approval in Codex `/hooks`.
   Refresh the Claude tool catalog once with `/tokeneconomizer:toolprune refresh-catalog`.

## Prepare the project

Use the selected project, the launch directory in `HARNESS_START_DIR` or the
saved default. Ignore the Harness installer itself. If the target is unclear,
ask for the project name, path or GitHub URL. Offer to defer if none exists.
Resolve a name with GitHub CLI. Clone a missing selected repository using
`gh repo clone`. Do not select or execute arbitrary neighboring projects.

Run `~/.local/bin/harness prepare /absolute/project`. Inspect CI, workspace
manifests, version files, README and AGENTS.md if detection fails. Resolve
toolchain and registry issues. Follow existing project commands. Keep version
pins and lockfiles intact. Do not change tracked project files during setup.
Verify the detected checks on a clean baseline. Report existing failures.
If local edits exist, leave them alone. Delivery isolates the task automatically.

## Optional integrations

- If no reviewer is configured, ask **Which review package should I install?
  You can also use built-in Codex review or skip it.** Follow [review package instructions](review.md).
- On a laptop, inspect the active Coder deployment. Ask **Is Coder available
  now, or should we set it up later?** only if this is unclear. Use
  `coder login URL` when needed. Discover the workspace and project path.
  Ask only to resolve ambiguity. Run `~/.local/bin/harness connect WORKSPACE /absolute/repo`.
  Add `--extend 8h` if requested and permitted. Use `coder ssh WORKSPACE` to
  verify the worker. Complete missing logins there. Keep credentials local.
  On a worker, skip the Coder connection step.

Run doctor again. Verify the launcher in a new shell and the weekly scheduler.
Report what works, what was skipped and any remaining access requirement.
