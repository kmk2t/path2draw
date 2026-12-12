import { bundleLicenses } from "path2draw-testing/bundle-licenses";
import { defineConfig } from "vite";

export default defineConfig({
  root: "src/web",
  base: "./",
  plugins: [
    bundleLicenses({
      allowlist: `${import.meta.dirname}/../path2draw/license-allowlist.json`,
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
