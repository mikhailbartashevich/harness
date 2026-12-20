# Installation

Use macOS or Debian 12+ / Ubuntu 24.04+. Setup needs internet access and may
request package manager permissions. It installs missing tools. Use
`./setup.sh --dry-run` to preview or `./setup.sh --non-interactive` to skip the agent interview.

| Component                                                                                                                                                                                                                | Purpose                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| [Codex CLI](https://developers.openai.com/codex/cli/)                                                                                                                                                                    | Analysis and implementation                                              |
| [Claude Code](https://code.claude.com/docs/en/setup)                                                                                                                                                                     | Optional review using the selected instructions                          |
| [Ponytail](https://github.com/DietrichGebert/ponytail) and [Matt Pocock skills](https://github.com/mattpocock/skills)                                                                                                    | Minimal changes and engineering workflows                                |
| [Microsoft TokenEconomizer](https://github.com/microsoft/TokenEconomizer/tree/main/plugin)                                                                                                                               | Plugin for both agents. Inspect hooks before enabling them               |
| [Linear](https://linear.app/docs/mcp), [Figma](https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/) and [GitHub](https://github.com/github/github-mcp-server/blob/main/docs/remote-server.md) | Remote MCP servers. Linear and GitHub use read-only endpoints by default |
| Git, GitHub CLI, ast-grep, ripgrep, tmux and Coder CLI                                                                                                                                                                   | Delivery, search and remote execution                                    |

Skill sources use the commit IDs in [config/sources.json](../config/sources.json). System tools
and CLIs use the package manager's current versions. Node.js 26 is the default development target. Setup also reuses compatible Node.js 22.13+ (22.x) and 24+ installations. Only the external TokenEconomizer hooks need Python 3.10 or later. Setup checks this separately.

Follow the [setup guide](setup.md) for sign-in and [review instructions](review.md)
for private review packages. Run `harness doctor` to inspect the local setup.
Setup copies the runtime to `~/.local/share/harness/app`, links the launcher
and skills, and configures the shell path for new sessions. The original clone
can move after setup. Run `~/.local/bin/harness configure` to revisit setup.
Machine settings live in `~/.config/harness/config.json`. Keep credentials out of this file.

[Back to Harness](../README.md)
