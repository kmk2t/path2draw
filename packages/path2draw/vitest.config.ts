import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";
import { withWasm } from "./scripts/wasm-plugin.mjs";

const src = (path: string) => fileURLToPath(new URL(`./src/${path}`, import.meta.url));

export default defineConfig({
  // The same tests with the drawing in the module, once `scripts/build-wasm.mjs` has made it
  plugins: process.env.PATH2DRAW_WASM ? [withWasm()] : [],
  resolve: {
    // "path2draw" also matches "path2draw/…", so the longer names come first
    alias: {
      path2draw: src("index.ts"),
    },
  },
  test: {
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
    exclude: configDefaults.exclude,
    setupFiles: ["./testing/dom.ts"],
    // style.steps.test.ts reads the CSS of the app; without this an imported CSS file is empty
    css: true,
  },
});
