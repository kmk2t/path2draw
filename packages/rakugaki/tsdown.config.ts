import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { defineConfig } from "tsdown";

// The package.json next to the built path2draw (dist/index.js); its exports have no "./package.json"
const path2drawEntry = createRequire(import.meta.url).resolve("path2draw");
const { version: path2drawVersion } = JSON.parse(
  readFileSync(new URL("../package.json", pathToFileURL(path2drawEntry)), "utf8"),
) as { version: string };
// The check of the licenses of what is bundled: a script of path2draw, out of its exports
const { bundleLicenses } = await import(
  new URL("../scripts/bundle-licenses.mjs", pathToFileURL(path2drawEntry)).href
);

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
  plugins: [
    bundleLicenses({
      allowlist: fileURLToPath(new URL("../license-allowlist.json", pathToFileURL(path2drawEntry))),
      root: import.meta.dirname,
    }),
  ],
});
