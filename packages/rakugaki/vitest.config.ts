import { defineConfig } from "vitest/config";

// The test of the plugin's hook, which ships in plugins/rakugaki and cannot hold its own test runner.
export default defineConfig({
  test: {
    include: ["../../plugins/rakugaki/scripts/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
  },
});
