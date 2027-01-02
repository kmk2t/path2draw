import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["scripts/*.test.ts", "testing/*.test.ts", "readme/!(*.browser).test.ts"],
  },
});
