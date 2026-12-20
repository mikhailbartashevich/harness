import { execaSync } from "execa";
import { archive } from "../bundle.js";
import { coderSchema, config, issueId, updateConfig } from "../runtime.js";

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
function ssh(workspace: string, command: string, input?: Uint8Array) {
  execaSync("coder", ["ssh", "--tty=false", workspace, command], {
    input,
    stdout: "inherit",
    stderr: "inherit",
    timeout: 1200000,
  });
}
export function connect(workspace: string, repo: string, extend?: string) {
  const target = coderSchema.parse({ workspace, repo, extend });
  ssh(
    workspace,
    `set -eu
cd ${quote(repo)}
git rev-parse --show-toplevel
mkdir -p "$HOME/.local/share/harness/app"
cd "$HOME/.local/share/harness/app"
tar -xzf -
bash setup.sh --workspace
export PATH="$HOME/.local/bin:$PATH"
cd ${quote(repo)}
"$HOME/.local/bin/harness" prepare .`,
    archive(),
  );
  updateConfig({ coder: target });
  console.log(
    `Installed. Sign in separately inside ${workspace}. Run ~/.local/bin/harness configure there.`,
  );
}
export function remote(action: "night" | "status", ticket: string) {
  const target = config().coder;
  if (!target) throw Error("Coder is not configured. Run harness configure.");
  const issue = issueId(ticket),
    session = `harness-${issue}`,
    log = `"$HOME/.local/share/harness/${issue}.log"`;
  const { workspace, extend } = target;
  if (action === "status")
    return ssh(
      workspace,
      `tmux has-session -t =${session} 2>/dev/null && echo Running; tail -n 25 ${log}`,
    );
  const repo = quote(target.repo);
  ssh(
    workspace,
    `cd ${repo} && test -x ~/.local/bin/harness && command -v tmux && git status --short`,
  );
  if (extend) execaSync("coder", ["schedule", "extend", workspace, extend], { stdio: "inherit" });
  const task = `umask 077; export PATH="$HOME/.local/bin:$PATH"; "$HOME/.local/bin/harness" run ${issue} >${log} 2>&1; echo "Exit $?" >>${log}`;
  ssh(workspace, `tmux new-session -d -s ${session} -c ${repo} ${quote(task)}`);
  console.log(`Dispatched ${issue} to ${workspace}. Run harness status ${issue}.`);
}
