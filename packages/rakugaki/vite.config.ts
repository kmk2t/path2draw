import { findPackageJSON } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig } from "vite";

// The check of the licenses of what is bundled: a script of path2draw, out of its exports
const path2draw = dirname(findPackageJSON("path2draw", import.meta.url) ?? "");
const { bundleLicenses } = await import(
  pathToFileURL(join(path2draw, "scripts/bundle-licenses.mjs")).href
);

export default defineConfig({
  root: "src/web",
  base: "./",
  plugins: [
    bundleLicenses({
      allowlist: join(path2draw, "license-allowlist.json"),
      root: import.meta.dirname,
    }),
  ],
  build: {
    outDir: "../../dist-web",
    emptyOutDir: true,
    assetsDir: "",
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    modulePreload: false,
    target: "es2022",
  },
});
