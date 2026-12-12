import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { bundleLicenses } from "path2draw-testing/bundle-licenses";
import { defineConfig } from "tsdown";

// The package.json next to the built path2draw (dist/index.js); its exports have no "./package.json"
const path2drawEntry = createRequire(import.meta.url).resolve("path2draw");
const { version: path2drawVersion } = JSON.parse(
  readFileSync(new URL("../package.json", pathToFileURL(path2drawEntry)), "utf8"),
) as { version: string };

export default defineConfig({
  entry: { cli: "src/cli-bin.ts" },
  format: "esm",
  platform: "node",
  target: "node22",
  dts: false,
  // tsconfig.json is for the typecheck; the build needs none of it
  tsconfig: false,
  fixedExtension: false,
  clean: true,
  define: { __P2D_VERSION__: JSON.stringify(path2drawVersion) },
  // Checks the licenses of what the command bundles (scripts/assemble.mjs writes THIRD-PARTY-LICENSES)
  plugins: [
    bundleLicenses({
      allowlist: `${import.meta.dirname}/../path2draw/license-allowlist.json`,
      root: import.meta.dirname,
    }),
  ],
});
