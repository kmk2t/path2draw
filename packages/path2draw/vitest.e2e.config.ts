import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.e2e*.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 30_000,
    reporters: ["default", "path2draw-testing/e2e-limit-reporter"],
  },
});
