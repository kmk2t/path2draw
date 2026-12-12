import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { bundleLicenses } from "./scripts/bundle-licenses.mjs";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: "cli/web",
  base: "./",
  resolve: {
    alias: [
      { find: /^path2draw\/ui$/, replacement: here("./src/ui.ts") },
      { find: /^path2draw$/, replacement: here("./src/index.ts") },
    ],
  },
  plugins: [
    bundleLicenses({ allowlist: here("./license-allowlist.json"), root: import.meta.dirname }),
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
