import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { bundleLicenses } from "../scripts/bundle-licenses.mjs";
import { docsMenu, docsPages, docsPlugin } from "./scripts/docs.ts";
import { sharePlugin } from "./scripts/share.ts";
import { siteBarPlugin } from "./scripts/site-bar.ts";

const root = fileURLToPath(new URL(".", import.meta.url));
const examples = join(root, "examples");

export const movedPages: Record<string, string> = {
  accessibility: "accessibility.md",
  agent: "agent.md",
  "app-keys": "keys-and-undo.md",
  errors: "errors.md",
  export: "export.md",
  "export-and-upload": "export.md",
  history: "keys-and-undo.md",
  mobile: "touch-screens.md",
  paths: "shapes-in-code.md",
  "save-and-restore": "saving.md",
};

/** The examples that became a page of their own, with their new address */
export const movedToPages: Record<string, string> = { "readme-heading": "readme/" };

export const examplePages = readdirSync(examples, { withFileTypes: true })
  .filter(
    (entry) =>
      entry.isDirectory() &&
      existsSync(join(examples, entry.name, "index.html")) &&
      !Object.hasOwn(movedPages, entry.name) &&
      !Object.hasOwn(movedToPages, entry.name),
  )
  .map((entry) => entry.name)
  .sort();

export const licensePlugin = (options: { merge?: boolean } = {}) =>
  bundleLicenses({ allowlist: join(root, "license-allowlist.json"), root, ...options });

export default defineConfig({
  root,
  // Relative URLs, so the built page works under any path (GitHub Pages serves it under /path2draw/)
  base: "./",
  plugins: [
    licensePlugin(),
    docsPlugin(),
    siteBarPlugin(docsMenu),
    sharePlugin(examplePages, docsPages),
  ],
  build: {
    target: "es2023",
    rollupOptions: {
      input: {
        index: join(root, "index.html"),
        examples: join(root, "examples.html"),
        "readme/index": join(root, "readme", "index.html"),
        "examples/index": join(examples, "index.html"),
        ...Object.fromEntries(
          [...examplePages, ...Object.keys(movedPages), ...Object.keys(movedToPages)].map(
            (name) => [`examples/${name}`, join(examples, name, "index.html")],
          ),
        ),
      },
    },
  },
});
