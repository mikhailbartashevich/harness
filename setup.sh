#!/usr/bin/env bash
# Bootstrap Node. Harness handles the rest of the machine setup.
set -euo pipefail
export HARNESS_START_DIR="$PWD"
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
mode=${1:-interactive}
case "$mode" in
  --dry-run)
    echo "Install Node, build Harness and check tools, agents, skills and MCP servers."
    echo "Configure PATH, local SQLite memory and weekly reports. No changes made."
    exit ;;
  --non-interactive|--workspace|interactive) ;;
  *) echo "Usage: ./setup.sh [--dry-run|--non-interactive|--workspace]" >&2; exit 2 ;;
esac
recover_setup() {
  local status=$?
  trap - ERR
  if [[ $mode == interactive && -t 0 ]] && command -v codex >/dev/null; then
    exec codex "Setup failed. Read docs/setup.md, diagnose and repair the missing prerequisite, rerun ./setup.sh --non-interactive and complete setup."
  fi
  exit "$status"
}
trap recover_setup ERR
node_ready() {
  command -v npm >/dev/null && command -v node >/dev/null &&
    node -e 'const [m,n]=process.versions.node.split(".").map(Number); process.exit(m>=24||m===22&&n>=13?0:1)'
}
if ! node_ready; then
  if [[ $(uname -s) == Darwin ]]; then
    if ! command -v brew >/dev/null; then
      curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh | bash
    fi
    brew install node
  elif ! command -v npm >/dev/null; then
    elevate=()
    if [[ $(id -u) != 0 ]]; then elevate=(sudo); fi
    "${elevate[@]}" apt-get update
    "${elevate[@]}" apt-get install -y npm
  fi
  node_ready || npm install --prefix "$HOME/.local" -g node@24
  hash -r
  node_ready
fi
# Installed copies and Coder workers already contain the portable bundle.
if [[ -f package.json && -f src/cli.ts ]]; then
  npm ci --include=dev --ignore-scripts --no-audit --no-fund
  npm run build
fi
node dist/harness.mjs install "${mode#--}"
if [[ $mode == interactive ]]; then exec "$HOME/.local/bin/harness" configure; fi
echo "Run ~/.local/bin/harness configure when ready."
