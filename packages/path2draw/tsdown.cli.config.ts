import { resolve } from "node:path";
import { defineConfig } from "tsdown";
import manifest from "./package.json" with { type: "json" };
import { bundleLicenses } from "./scripts/bundle-licenses.mjs";

export default defineConfig({
  entry: { cli: "cli/cli-bin.ts" },
  outDir: "dist/p2d",
  format: "esm",
  platform: "node",
  target: "node22",
  dts: false,
  // tsconfig.cli.json is for the typecheck; the build needs none of it
  tsconfig: false,
  fixedExtension: false,
  clean: true,
  define: { __P2D_VERSION__: JSON.stringify(manifest.version) },
  plugins: [
    bundleLicenses({
      allowlist: resolve(import.meta.dirname, "license-allowlist.json"),
      root: import.meta.dirname,
    }),
  ],
});
