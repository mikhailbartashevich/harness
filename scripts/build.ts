import { chmodSync } from "node:fs";
import { build } from "esbuild";

const outfile = "dist/harness.mjs";
await build({
  entryPoints: ["src/cli.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  outfile,
  banner: {
    js: `#!/usr/bin/env node
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);`,
  },
});
chmodSync(outfile, 0o755);
