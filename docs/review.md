# Install the user's review package

This file is for the setup agent. The package is optional. If the user selects built-in Codex review, run `~/.local/bin/harness review --codex` and skip package installation. This starts a separate read-only session after local checks pass.

1. Ask which package to use if the user has not selected one. Accept a local
   path, repository URL, or exact package name. Clarify ambiguous sources.
   If skipped, leave a fresh machine unconfigured. To disable an existing
   reviewer, run `~/.local/bin/harness review --off`.
2. Inspect the selected source, version, license, install instructions and
   scripts. Confirm the publisher. Use the user's approved version or pin
   the resolved revision. Keep private packages outside this checkout.
   Do not grant unrelated permissions or send secrets to the package.
3. Install it following its instructions. Choose one supported interface.
   - For a text skill, register the installed, self-contained instructions
     with `~/.local/bin/harness review --instructions /absolute/path/SKILL.md`.
     Claude Code reads them with the staged diff and read-only file tools.
   - For a CLI, register `~/.local/bin/harness review --command /absolute/path/to/review`.
     The command runs from the project root against staged work. Exit zero
     means pass. Print actionable failures and exit nonzero to request fixes.
     Use a small local wrapper if it needs flags. Do not embed credentials.
4. Verify the package with its version or status command. Test it on a scratch
   change if supported. Check `~/.local/bin/harness doctor`. Report the
   installed revision and any unverified behavior. If no compatible interface
   exists, explain why and leave review disabled on a fresh install.
