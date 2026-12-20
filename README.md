# ![Harness](docs/assets/harness.svg)

**Turn a Linear issue into a checked GitHub pull request.** Run Codex on your laptop or hand the same task to a Coder workspace overnight. Add Claude Code or your own reviewer when you need a second pass.

[![Tests](https://github.com/mikhailbartashevich/harness/actions/workflows/test.yml/badge.svg)](https://github.com/mikhailbartashevich/harness/actions/workflows/test.yml) &nbsp; **macOS · Linux** &nbsp; / &nbsp; Python 3.11+ · Node 22+

[Installation](docs/installation.md) · [Project rules](docs/project.md) · [Code review](docs/review.md) · [Coder](docs/coder.md) · [Memory](docs/learning.md)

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

| To do this | Run |
| --- | --- |
| Inspect the issue and get a plan | `harness run ENG-123 --plan` |
| Review a checked patch locally | `harness run ENG-123 --local` |
| Open a draft PR and follow CI | `harness run ENG-123` |
| Send the task to Coder | `harness night ENG-123` |
| Check the remote run | `harness status ENG-123` |

### What happens before a push

1. **Plan and implement.** Codex reads Linear, linked designs and repository rules in one session. Local edits stay in place. Harness uses a separate clone when needed.
2. **Check the patch.** Harness runs TypeScript, lint, available tests and your optional reviewer. It verifies the committed files match the checked patch.
3. **Follow CI.** Harness waits for all checks, groups failures into one repair and repeats local checks before pushing. If a teammate pushes, it follows the new commit.

Harness never force-pushes or merges the PR. Git operations and CI polling use no model calls.

### Learn from each run

`harness memory` shows the repository lessons used for the next ticket.
`harness weekly` previews the local report on CI delays, repeated failures and user corrections.
The [feedback skill](skills/delivery-feedback/SKILL.md) records why a follow-up was needed and what could prevent it.

## Inside the repository

| Directory | Responsibility |
| --- | --- |
| [src/harness/setup](src/harness/setup) | Installation, diagnostics, project discovery and tool versions |
| [src/harness/delivery](src/harness/delivery) | Codex, Claude Code, Git, CI and Coder handoff |
| [src/harness/insights](src/harness/insights) | Local memory, weekly analysis and scheduling |
| [skills](skills) | Instructions for delivery and follow-up conversations |
| [config](config) | Pinned third-party skill revisions |
| [docs](docs) | Guides for users and setup agents |
| [tests](tests) | Offline tests with temporary Git repositories |

Start with the [CLI](src/harness/cli.py) or trace a ticket through the [delivery pipeline](src/harness/delivery/pipeline.py).

```sh
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

Tests simulate hosted services. They need no credentials and publish nothing.
