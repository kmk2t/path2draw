import { existsSync, readdirSync } from "node:fs";
import { findPackageJSON } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { defineConfig } from "vite";

const root = fileURLToPath(new URL(".", import.meta.url));
const examples = join(root, "examples");

export const examplePages = readdirSync(examples, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(join(examples, entry.name, "index.html")))
  .map((entry) => entry.name)
  .sort();

// The check of the licenses of what the site bundles is a script of path2draw, out of its exports (it does
// not ship): it is found through path2draw, a dependency of the demo, and read from there.
const path2draw = dirname(findPackageJSON("path2draw", import.meta.url) ?? "");
const { bundleLicenses } = await import(
  pathToFileURL(join(path2draw, "scripts/bundle-licenses.mjs")).href
);

export const licensePlugin = (options: { merge?: boolean } = {}) =>
  bundleLicenses({ allowlist: join(path2draw, "license-allowlist.json"), root, ...options });

export default defineConfig({
  root,
  // Relative URLs, so the built page works under any path (GitHub Pages serves it under /path2draw/)
  base: "./",
  plugins: [licensePlugin()],
  build: {
    target: "es2023",
    rollupOptions: {
      input: {
        index: join(root, "index.html"),
        examples: join(root, "examples.html"),
        "examples/index": join(examples, "index.html"),
        ...Object.fromEntries(
          examplePages.map((name) => [`examples/${name}`, join(examples, name, "index.html")]),
        ),
      },
    },
  },
});
