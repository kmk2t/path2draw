import { defineConfig } from "vitest/config";

// The end-to-end tests of p2d: they start the built command (bun run build first) and drive its page in
// Chromium through Playwright. CI gives them a time budget (path2draw-testing/e2e-limit-reporter).
export default defineConfig({
  test: {
    include: ["src/**/*.e2e*.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 30_000,
    reporters: ["default", "path2draw-testing/e2e-limit-reporter"],
  },
});
