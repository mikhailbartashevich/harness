#!/usr/bin/env bash
# Install the CLI first. Use an interactive agent for machine-specific choices.
set -euo pipefail
export HARNESS_START_DIR="$PWD"
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
mode=${1:-interactive}
case "$mode" in
  --dry-run)
    echo "Install missing prerequisites, Codex CLI, Claude Code, gh, ast-grep, rg, tmux and Coder CLI."
    echo "Install pinned skills and TokenEconomizer, configure Linear, Figma and read-only GitHub MCP."
    echo "Install a standalone copy, configure PATH and weekly reports, then start the setup agent. No changes made."
    exit ;;
  --non-interactive|--workspace|interactive) ;;
  *) echo "Usage: ./setup.sh [--dry-run|--non-interactive|--workspace]" >&2; exit 2 ;;
esac
has() { command -v "$1" >/dev/null 2>&1; }
python_ok() { has python3 && python3 -c 'import sys; sys.exit(sys.version_info < (3,11))'; }
node_ok() { has node && node -e 'process.exit(+process.versions.node.split(".")[0]<22?1:0)'; }
download_run() {
  local url=$1 script
  shift
  script=$(mktemp)
  curl --proto '=https' -fsSL --retry 3 "$url" -o "$script"
  bash "$script" "$@"
  unlink "$script"
}
recover_setup() {
  local status=$?
  trap - ERR
  if [[ $mode == interactive && -t 0 ]] && has codex; then
    exec codex "Setup failed. Read docs/setup.md. Inspect the machine, resolve the first failed prerequisite, rerun ./setup.sh --non-interactive and finish the interview. Never print secrets."
  fi
  exit "$status"
}
trap recover_setup ERR
mkdir -p "$HOME/.local/bin"
case "$(uname -s)" in
  Darwin)
    has brew || download_run https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh
    for tool in git gh tmux; do has "$tool" || brew install "$tool"; done
    has rg || brew install ripgrep
    python_ok || brew install python
    node_ok && has npm || brew install node
    ;;
  Linux)
    packages=()
    for tool in git gh tmux curl; do has "$tool" || packages+=("$tool"); done
    has rg || packages+=(ripgrep)
    python_ok || packages+=(python3)
    has npm || packages+=(npm)
    if ((${#packages[@]})); then
      has apt-get || { echo "Preinstall ${packages[*]} with your package manager." >&2; exit 1; }
      if [[ $(id -u) == 0 ]]; then
        apt-get update && apt-get install -y "${packages[@]}"
      else
        sudo apt-get update && sudo apt-get install -y "${packages[@]}"
      fi
    fi
    node_ok || npm install --prefix "$HOME/.local" -g node@22
    ;;
  *) echo "Use macOS or Linux." >&2; exit 1 ;;
esac
# Bash may still resolve the system Node after a user-local install.
hash -r
python_ok || { echo "Python 3.11+ unavailable." >&2; false; }
node_ok || { echo "Node 22+ unavailable." >&2; false; }
for spec in codex:@openai/codex claude:@anthropic-ai/claude-code ast-grep:@ast-grep/cli; do
  has "${spec%%:*}" || npm install --prefix "$HOME/.local" -g "${spec#*:}"
done
if [[ $mode != --workspace ]] && ! has coder; then
  download_run https://coder.com/install.sh --method=standalone --prefix="$HOME/.local"
fi
PYTHONPATH="$PWD/src" python3 -BP -m harness.setup.install
if [[ $mode == interactive ]]; then
  exec "$HOME/.local/bin/harness" configure
fi
echo "Run ~/.local/bin/harness configure when ready."
