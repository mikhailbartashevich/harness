# ![Harness](docs/assets/harness.svg)

**Turn a Linear issue into a checked GitHub pull request.** Run Codex on your laptop or hand the same task to a Coder workspace overnight. Add Claude Code or your own reviewer when you need a second pass.

[![Tests](https://github.com/mikhailbartashevich/harness/actions/workflows/test.yml/badge.svg)](https://github.com/mikhailbartashevich/harness/actions/workflows/test.yml) &nbsp; **macOS · Linux** &nbsp; / &nbsp; TypeScript 7.1 · Node.js 26 · Oxlint · Oxfmt

[Installation](docs/installation.md) · [Model selection](docs/models.md) · [Project rules](docs/project.md) · [Code review](docs/review.md) · [Coder](docs/coder.md) · [Memory](docs/learning.md)

## Get started

```sh
git clone https://github.com/mikhailbartashevich/harness.git
cd harness
./setup.sh
```

The setup agent checks your machine, installs missing tools and prepares your project.
Choose a repository, sign in and skip any integrations you don't need.

## Give it a ticket

Ask Codex or Claude Code to **deliver ENG-123**, or pass an issue ID or Linear URL to the CLI.

| To do this                       | Run                           |
| -------------------------------- | ----------------------------- |
| Inspect the issue and get a plan | `harness run ENG-123 --plan`  |
| Review a checked patch locally   | `harness run ENG-123 --local` |
| Recheck ticket acceptance        | `harness verify ENG-123`      |
| Open a draft PR and follow CI    | `harness run ENG-123`         |
| Send the task to Coder           | `harness night ENG-123`       |
| Inspect active model defaults    | `harness models`              |
| Check the remote run             | `harness status ENG-123`      |

### What happens before a push

1. **Plan and implement.** Codex reads Linear, linked designs and repository rules. Harness freezes a [verification plan](docs/acceptance.md) for supported Vitest projects before implementation. Local edits stay in place.
2. **Check the patch.** Harness runs TypeScript, lint, tests, available Storybook checks and your optional reviewer. It verifies that the commit matches the checked patch.
3. **Follow CI.** Harness waits for all checks, groups failures into one repair and repeats local checks before pushing. If a teammate pushes, it follows the new commit.

Harness never force-pushes or merges the PR. Git operations and CI polling use no model calls.

### Learn from each run

`harness memory` shows the repository lessons used for the next ticket.
`harness weekly` previews the local report on CI delays, repeated failures and user corrections.
The [feedback skill](skills/delivery-feedback/SKILL.md) records why a follow-up was needed and what could prevent it.

## Inside the repository

| Directory                    | Responsibility                                                 |
| ---------------------------- | -------------------------------------------------------------- |
| [src/setup](src/setup)       | Installation, diagnostics, project discovery and tool versions |
| [src/delivery](src/delivery) | Codex, Claude Code, Git, CI and Coder handoff                  |
| [src/insights](src/insights) | Local memory, weekly analysis and scheduling                   |
| [skills](skills)             | Instructions for delivery and follow-up conversations          |
| [config](config)             | Pinned third-party skill revisions                             |
| [docs](docs)                 | Guides for users and setup agents                              |
| [tests](tests)               | Offline tests with temporary Git repositories                  |

Start with the [CLI](src/cli.ts) or trace a ticket through the [delivery pipeline](src/delivery/pipeline.ts).

```sh
npm ci
npm run check
```

Tests simulate hosted services. They need no credentials and publish nothing.

## Evaluate a model

Run the [React 19 and RTK Query challenge](https://github.com/mikhailbartashevich/harness-react-rtkq/tree/challenge) with your local Codex CLI.
This uses your account. It keeps the patch in a temporary project and never opens a PR.

```sh
EVAL_MODEL=gpt-6.3-astra EVAL_EFFORT=medium npm run stress
```

See the [stage defaults](docs/models.md) and [quality, time and token tables](docs/model-results.md) for five GPT-6.1 to 6.3 models. The [first study](docs/evaluations.md) covers earlier models and prompt changes.
The [frontend benchmark](evals/frontend) includes React Hook Form, generated clients, Storybook and route-level mutation tests.
The [demo project](https://github.com/mikhailbartashevich/harness-react-rtkq) includes a runnable `harness verify UI-42` example.
