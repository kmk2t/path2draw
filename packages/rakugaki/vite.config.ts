import { bundleLicenses } from "path2draw-testing/bundle-licenses";
import { defineConfig } from "vite";

export default defineConfig({
  root: "src/web",
  base: "./",
  // Checks the licenses of what the page bundles (scripts/assemble.mjs writes THIRD-PARTY-LICENSES)
  plugins: [
    bundleLicenses({
      allowlist: `${import.meta.dirname}/../path2draw/license-allowlist.json`,
      root: import.meta.dirname,
    }),
  ],
  build: {
    outDir: "../../dist-web",
    emptyOutDir: true,
    // The script next to index.html, as scripts/assemble.mjs puts it in dist/ beside THIRD-PARTY-LICENSES
    assetsDir: "",
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    modulePreload: false,
    target: "es2022",
  },
});
