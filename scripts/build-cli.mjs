/** Bundles src/cli into cli/dist and packs it, so it can be installed without this repository. */
import { execSync } from "node:child_process";
import { build } from "esbuild";

await build({
  entryPoints: ["src/cli/main.ts"],
  outfile: "cli/dist/siteiq.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  tsconfig: "tsconfig.json",
  // Installed alongside the command, or only used on a serverless host.
  external: ["playwright", "axe-core", "@sparticuz/chromium"],
  banner: {
    js: '#!/usr/bin/env node\nimport { createRequire } from "node:module";\nconst require = createRequire(import.meta.url);',
  },
  logLevel: "warning",
});
execSync("npm pack", { cwd: "cli", stdio: "inherit" });
