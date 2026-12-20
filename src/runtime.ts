import { createHash, randomUUID } from "node:crypto";
import {
  accessSync,
  constants,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { execa, execaSync } from "execa";
import { z } from "zod";

export const root = dirname(import.meta.dirname);
export const home = homedir();
export const data = join(home, ".local/share/harness");
export const app = join(data, "app");
export const configPath = join(home, ".config/harness/config.json");
export const argv = z.tuple([z.string().min(1)]).rest(z.string());
export const reviewSchema = z.union([
  z.strictObject({ codex: z.literal(true) }),
  z.object({ instructions: z.string().min(1) }),
  z.object({ command: argv }),
]);
export const coderSchema = z.object({
  workspace: z.string().regex(/^[\w][\w.-]*(?:\/[\w][\w.-]*)?$/),
  repo: z.string().regex(/^\/[^\n\r\0]*$/),
  extend: z
    .string()
    .regex(/^[1-9]\d*[hm]$/)
    .nullish(),
});
const preferences = z.looseObject({
  project: z.string().optional(),
  review: reviewSchema.optional(),
  coder: coderSchema.optional(),
});
export const config = () => preferences.parse(readJson(configPath));
export function updateConfig(patch: Partial<z.infer<typeof preferences>>) {
  save(configPath, preferences.parse({ ...config(), ...patch }));
}
export const text = (path: string | number) => readFileSync(path, "utf8");
export function readJson(path: string): unknown {
  return existsSync(path) ? JSON.parse(text(path)) : {};
}
export function write(path: string, content: string, mode = 0o600) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = `${path}.${randomUUID()}.tmp`;
  writeFileSync(tmp, content, { mode });
  renameSync(tmp, path);
}
export function save(path: string, value: unknown) {
  write(path, `${JSON.stringify(value, null, 2)}\n`);
}
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const id = () => `${Date.now()}-${randomUUID()}`;
export function issueId(input: string) {
  const match =
    /^(?:https:\/\/linear\.app\/[\w-]+\/issue\/)?([a-z][a-z0-9_]*-\d+)(?:[/?#].*)?$/i.exec(input);
  if (!match) throw Error("Expected a Linear issue ID or URL");
  return match[1].toUpperCase();
}
export function which(name: string) {
  for (const dir of process.env.PATH?.split(":") ?? []) {
    const path = resolve(dir, name);
    try {
      accessSync(path, constants.X_OK);
      return path;
    } catch {}
  }
}
export function childEnv() {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CI: "true",
    GIT_TERMINAL_PROMPT: "0",
    TE_TOOLPRUNE: "off",
    COREPACK_ENABLE_AUTO_PIN: "0",
    COREPACK_ENABLE_DOWNLOAD_PROMPT: "0",
  };
  for (const key of ["GH_TOKEN", "GITHUB_TOKEN", "CODER_SESSION_TOKEN", "LINEAR_API_KEY"])
    delete env[key];
  return env;
}
const options = {
  reject: false,
  timeout: 120000,
  maxBuffer: 64 * 1024 * 1024,
  stdin: "ignore",
} as const;
export function probe(file: string, args: string[], cwd?: string) {
  return execaSync(file, args, { ...options, cwd });
}
export function output(file: string, args: string[], cwd?: string) {
  const r = probe(file, args, cwd);
  if (r.failed)
    throw Error(`${file} failed: ${(r.stderr || r.stdout || r.code || "").slice(-1500)}`);
  return r.stdout.trim();
}
export const git = (...args: string[]) => output("git", args);

// Run long jobs without a shell. Terminate the entire process group on timeout.
export async function job(file: string, args: string[], input = "", seconds = 1200) {
  const proc = execa(file, args, {
    input,
    reject: false,
    env: childEnv(),
    extendEnv: false,
    detached: true,
    maxBuffer: 128 * 1024 * 1024,
  });
  const stop = () => {
    if (proc.pid)
      try {
        process.kill(-proc.pid, "SIGKILL");
      } catch {}
  };
  const timer = setTimeout(stop, seconds * 1000);
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    const result = await proc;
    if (result.signal || result.code === "ENOENT")
      throw Error(`${file} interrupted, missing or timed out`);
    return result;
  } finally {
    clearTimeout(timer);
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}
export async function checked(file: string, args: string[], input = "", seconds = 1200) {
  const r = await job(file, args, input, seconds);
  if (r.failed) throw Error(`${file} failed: ${(r.stderr || r.stdout).slice(-1500)}`);
  return r.stdout.trim();
}
