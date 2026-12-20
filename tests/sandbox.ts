import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, vi } from "vitest";
import { git, root, write } from "../src/runtime.js";

export const cli = join(root, "dist/harness.mjs");
export function shim(name: string, script: string) {
  write(join(process.cwd(), "../.local/bin", name), `#!/bin/sh\nset -eu\n${script}\n`, 0o755);
}

export function sandbox() {
  let folder: string;
  beforeEach(() => {
    vi.resetModules();
    folder = mkdtempSync(join(tmpdir(), "harness-test-"));
    for (const [key, value] of Object.entries({
      HOME: folder,
      CODEX_HOME: join(folder, ".codex"),
      CLAUDE_CONFIG_DIR: join(folder, ".claude"),
      PATH: `${join(folder, ".local/bin")}:${process.env.PATH}`,
      SHELL: "/bin/zsh",
      ZDOTDIR: folder,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "demo@example.org",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "demo@example.org",
      npm_config_offline: "true",
    }))
      vi.stubEnv(key, value);
    git("init", "-q", "-b", "main", join(folder, "repo"));
    process.chdir(join(folder, "repo"));
  });
  afterEach(() => {
    process.chdir(root);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    rmSync(folder, { recursive: true, force: true });
  });
}
