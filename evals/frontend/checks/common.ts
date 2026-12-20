import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { execaSync } from "execa";

export const root = resolve(import.meta.dirname, "..");
export const read = (file: string) => readFileSync(file, "utf8");
export const cases = (task: string) =>
  readdirSync(join(root, "artifacts"))
    .filter((id) => id.endsWith("." + task))
    .map((id) => join(root, "artifacts", id))
    .filter((dir) => existsSync(join(dir, "solution.tsx")));
export function prepare(dir: string, files: string[]) {
  const source = read(join(dir, "solution.tsx"));
  for (const file of ["Api.ts", "kit.tsx", "AppRoutes.tsx"]) {
    const path = file === "Api.ts" ? "generated" : "fixtures";
    writeFileSync(join(dir, file), read(join(root, path, file)));
  }
  writeFileSync(
    join(dir, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2024",
        module: "ESNext",
        moduleResolution: "bundler",
        strict: true,
        jsx: "react-jsx",
        skipLibCheck: true,
        noEmit: true,
      },
      files,
    }),
  );
  const check = execaSync(resolve(root, "../../node_modules/.bin/tsc"), ["-p", dir], {
    cwd: dir,
    reject: false,
  });
  writeFileSync(join(dir, "typecheck.log"), check.stdout + check.stderr);
  return { source, types: !check.failed && !/@ts-(?:ignore|nocheck)/.test(source) };
}
export function record(dir: string, stats: Record<string, unknown>) {
  const result = { ...JSON.parse(read(join(dir, "usage.json"))), ...stats };
  writeFileSync(join(dir, "result.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
}
