# Harness

Turn a Linear issue into a draft GitHub PR. Run it on a laptop or in a Coder workspace.

```sh
git clone https://github.com/mikhailbartashevich/harness.git
cd harness
./setup.sh
```

Setup starts Codex. It asks which review package to install and whether you use Coder.
Skip either one. Run `~/.local/bin/harness configure` to finish later.

## Run a ticket

Use a clean checkout of a trusted TypeScript project. Install its dependencies first.
Keep the harness checkout in place. Add `~/.local/bin` to your shell path.

```sh
harness run ENG-123 --plan    # Read the issue and inspect the project
harness run ENG-123 --local   # Leave a checked patch staged
harness run ENG-123           # Create a draft PR and follow CI
```

Choose one mode per run. A Linear issue URL also works. In either agent, ask
the `linear-to-pr` skill to deliver the issue. Run one task per checkout.

1. Codex reads Linear, relevant Figma designs and repo rules. It plans and implements in one session.
2. Harness checks the staged patch, TypeScript, lint and available tests.
3. The selected reviewer checks the patch. Without a reviewer, the PR records that review was skipped.
4. Harness commits the checked tree and pushes once. It uses the project PR template and default branch.
5. The runner waits for two complete CI snapshots 30 seconds apart. It groups failures into one repair.
   It reruns all local checks before each push. It never force-pushes or merges the PR.

If a teammate pushes, the runner fetches the new head and follows its checks.
If the histories diverge, it saves the old tip on a local branch. It repairs the
new head only if the failure persists.

## Keep token use low

- Git, local checks, CI polling and Coder dispatch use no model calls.
- Each repair gets a short task summary and up to 6,000 characters of feedback.
  The runner drops repeated diagnostic lines. It disables Linear and Figma on retries.
- Claude reviews only the staged delta when a review skill is configured.
- Each patch gets three local attempts. A repeated failed tree stops the loop.
  CI allows two repair pushes and a two-hour watch window. Empty, skipped-only
  or cancelled checks do not count as a pass. Review draft PR policies if CI never starts.
- See `~/.local/share/harness/runs/ISSUE/RUN/usage.json` for CLI-reported token counts.
  External tools and plugin calls may bill separately. Keep run logs private.

## Setup details

Use macOS or Debian 12+ / Ubuntu 24.04+. Setup needs internet access and may
request package manager permissions. It installs missing tools. Use
`./setup.sh --dry-run` to preview or `./setup.sh --non-interactive` to skip the agent interview.

| Component | Purpose |
| --- | --- |
| [Codex CLI](https://developers.openai.com/codex/cli/) | Analysis and implementation |
| [Claude Code](https://code.claude.com/docs/en/setup) | Optional review using the selected instructions |
| [Ponytail](https://github.com/DietrichGebert/ponytail) and [Matt Pocock skills](https://github.com/mattpocock/skills) | Minimal changes and engineering workflows |
| [Microsoft TokenEconomizer](https://github.com/microsoft/TokenEconomizer/tree/main/plugin) | Plugin for both agents. Inspect hooks before enabling them |
| [Linear](https://linear.app/docs/mcp), [Figma](https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/) and [GitHub](https://github.com/github/github-mcp-server/blob/main/docs/remote-server.md) | Remote MCP servers. Linear and GitHub use read-only endpoints by default |
| Git, GitHub CLI, ast-grep, ripgrep, tmux and Coder CLI | Delivery, search and remote execution |

Skill sources use the commit IDs in [sources.json](sources.json). System tools
and CLIs use the package manager's current versions. The runner uses Python
3.11+ and its standard library. Setup requires Node 22+ for npm tools.

Follow [SETUP.md](SETUP.md) for sign-in and [INSTALL-REVIEW.md](INSTALL-REVIEW.md)
for private review packages. Run `harness doctor` to inspect the local setup.
Machine settings live in `~/.config/harness/config.json`. Keep credentials out of this file.

## Project rules

Harness detects npm, pnpm, Yarn and Bun from `packageManager` or lockfiles.
It looks for typecheck and lint scripts. It can use the local TypeScript
compiler with `--noEmit`. It runs `test:ci` or `test` when available.
Define missing or extra commands in a project-root `.harness.json`.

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

## Overnight work

Use an existing [Coder workspace](https://coder.com/docs/workspaces/workspace-access)
with a persistent home directory, a project clone and the project toolchain.
Preinstall system dependencies if the workspace cannot run unattended package installs.

```sh
coder login https://coder.example.com
harness connect dev /home/coder/project --extend 8h
coder ssh dev
# In the remote terminal
~/.local/bin/harness configure
exit
# Back on the laptop
harness night ENG-123
harness status ENG-123
```

The connection uploads only the runtime files. Sign in separately on the worker.
A detached tmux session runs the job immediately. Confirm that it started before
closing the laptop. Coder can [stop idle workspaces](https://coder.com/docs/workspaces/workspace-scheduling)
while tmux is running. The optional extension applies to each job and respects template limits.

## Verify

```sh
python3 -m unittest discover -s tests -v
```

Tests use temporary Git remotes. They simulate model responses, GitHub CI and Coder transport.
They do not require credentials or publish anything.
