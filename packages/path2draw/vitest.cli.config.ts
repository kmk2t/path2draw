import { fileURLToPath } from "node:url";
import { playwright } from "@vitest/browser-playwright";
import { configDefaults, defineConfig } from "vitest/config";
import { launchOptions } from "./testing/launch-options.mjs";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const wsEndpoint = process.env.PW_TEST_CONNECT_WS_ENDPOINT;
const chromium = playwright(wsEndpoint ? { connectOptions: { wsEndpoint } } : { launchOptions });
const e2e = "cli/**/*.e2e*.test.ts";
const browser = "cli/**/*.browser.test.ts";

export default defineConfig({
  resolve: {
    alias: [
      { find: /^path2draw\/ui$/, replacement: here("./src/ui.ts") },
      { find: /^path2draw$/, replacement: here("./src/index.ts") },
    ],
  },
  test: {
    reporters: ["default", "./testing/e2e-limit-reporter.mjs"],
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          include: ["cli/**/*.test.ts", "../../plugins/rakugaki/scripts/*.test.ts"],
          exclude: [...configDefaults.exclude, e2e, browser],
          testTimeout: 30_000,
        },
      },
      {
        extends: true,
        test: {
          name: "browser",
          include: [browser],
          setupFiles: ["./testing/browser-setup.ts"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium", provider: chromium }],
          },
        },
      },
      {
        extends: true,
        test: {
          name: "e2e",
          environment: "node",
          include: [e2e],
          fileParallelism: false,
          testTimeout: 30_000,
        },
      },
    ],
  },
});
