import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import { launchOptions } from "./testing/launch-options.mjs";

const wsEndpoint = process.env.PW_TEST_CONNECT_WS_ENDPOINT;
const chromium = playwright(wsEndpoint ? { connectOptions: { wsEndpoint } } : { launchOptions });

// Files that drive a real browser through Playwright or a real CLI process. CI gives the "e2e" and
// "browser" projects a time limit (see testing/e2e-limit-reporter.mjs); "unit" always runs in full.
// A new test file is "unit" until it is listed here.
const e2eFiles = [
  "src/cli-bin.e2e.test.ts",
  "src/cli-bin.e2e-lan.test.ts",
  "src/cli-bin.e2e-image.test.ts",
  "src/web/main.e2e.test.ts",
];

export default defineConfig({
  test: {
    reporters: ["default", "path2draw-testing/e2e-limit-reporter"],
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          include: ["src/**/*.test.ts", "../../plugins/rakugaki/scripts/*.test.ts"],
          exclude: [...e2eFiles, "**/*.browser.test.ts"],
          fileParallelism: false,
          testTimeout: 30_000,
        },
      },
      {
        test: {
          name: "e2e",
          environment: "node",
          include: e2eFiles,
          fileParallelism: false,
          testTimeout: 30_000,
        },
      },
      {
        test: {
          name: "browser",
          include: ["src/**/*.browser.test.ts"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium", provider: chromium }],
          },
        },
      },
    ],
  },
});
