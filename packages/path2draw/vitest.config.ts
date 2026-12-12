import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

const src = (path: string) => fileURLToPath(new URL(`./src/${path}`, import.meta.url));

export default defineConfig({
  resolve: {
    // "path2draw" also matches "path2draw/…", so the longer names come first
    alias: {
      path2draw: src("index.ts"),
    },
  },
  test: {
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
    // vitest.browser.config.ts and vitest.e2e.config.ts run these
    exclude: [...configDefaults.exclude, "**/*.browser.test.ts", "**/*.e2e*.test.ts"],
  },
});
