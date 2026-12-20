# Set up this machine

Act as the setup agent. Use concise English. Ask one question at a time.
Do not start a delivery run, create a PR, or change a target repository during setup.

1. Run `~/.local/bin/harness doctor`. If this command is missing, run
   `./setup.sh --non-interactive` from the harness checkout. Do not start a nested agent.
2. Ask **Which code review package should I install? Give me its path, URL, or package name. You can skip it.**
   Follow [INSTALL-REVIEW.md](INSTALL-REVIEW.md). Do not assume a package.
3. Ask **Is Coder available now, or should we set it up later?**
   If this is already a Coder worker, skip connecting to another workspace.
   If available, ask for the deployment URL, workspace name, absolute repository
   path and desired runtime. Check the active deployment. Use `coder login URL`
   in an interactive terminal. Never request tokens in chat.
   Verify the workspace and path with the user. Run
   `~/.local/bin/harness connect WORKSPACE /absolute/repo --extend 8h`
   with their choices. Omit the extension if autostop is disabled or not desired.
   Use `coder ssh WORKSPACE` to complete worker setup. Run
   `~/.local/bin/harness configure` there in an interactive terminal.
   Install the chosen review package there too. Keep credentials on each host.
4. Help the user sign in where needed. Use `gh auth login`, `gh auth setup-git`,
   `codex login` and `claude auth login`. Use `codex mcp login linear` and
   `codex mcp login figma`. Use Claude's `/mcp` to authorize the same servers.
   Verify GitHub CLI access. GitHub MCP is optional. If its OAuth flow is
   unavailable, leave it disconnected. Do not write tokens to files or arguments.
5. Explain the TokenEconomizer hooks. Have the user inspect them in Codex
   with `/hooks`. Restart after approval. In Claude Code run
   `/tokeneconomizer:toolprune refresh-catalog` once. Never bypass hook trust.
6. Ensure the login shell finds `~/.local/bin`. Offer to add it to the correct
   shell profile if needed. Check Git identity and the project's dependency
   install instructions. Run `harness doctor` again. Report ready, skipped and
   unverified items. Show `harness run ENG-123 --plan` as an example.
