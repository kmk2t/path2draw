import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundleLicenses } from "path2draw-testing/bundle-licenses";
import { defineConfig } from "vite";

const root = fileURLToPath(new URL(".", import.meta.url));
const examples = join(root, "examples");

export const examplePages = readdirSync(examples, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(join(examples, entry.name, "index.html")))
  .map((entry) => entry.name)
  .sort();

// The site bundles path2draw and the packages of the examples: their licenses are checked against the
// allowlist of the repository, and their full text goes in dist/THIRD-PARTY-LICENSES
export const licenseAllowlist = join(root, "../packages/path2draw/license-allowlist.json");

export default defineConfig({
  root,
  // Relative URLs, so the built page works under any path (GitHub Pages serves it under /path2draw/)
  base: "./",
  plugins: [bundleLicenses({ allowlist: licenseAllowlist, root })],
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
