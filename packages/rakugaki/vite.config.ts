import { defineConfig } from "vite";

export default defineConfig({
  root: "src/web",
  base: "./",
  build: {
    outDir: "../../dist-web",
    emptyOutDir: true,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    modulePreload: false,
    target: "es2022",
  },
});
