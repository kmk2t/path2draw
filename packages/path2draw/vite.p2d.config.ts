import { resolve } from "node:path";
import { defineConfig } from "vite";
import { bundleLicenses } from "./scripts/bundle-licenses.mjs";

// The page of p2d; scripts/p2d-assemble.mjs makes it one dist/p2d/index.html
export default defineConfig({
  root: "src/p2d/web",
  base: "./",
  plugins: [
    bundleLicenses({
      allowlist: resolve(import.meta.dirname, "license-allowlist.json"),
      root: import.meta.dirname,
    }),
  ],
  build: {
    outDir: "../../../dist-web",
    emptyOutDir: true,
    assetsDir: "",
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    modulePreload: false,
    target: "es2022",
  },
});
