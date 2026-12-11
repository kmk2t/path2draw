import { fileURLToPath } from "node:url";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import { pickBrowsers } from "./testing/browsers.ts";

const webkitAndFirefox = [
  "src/pointer/attach.browser.test.ts",
  "src/pointer/pen.browser.test.ts",
  "src/pointer/zoom.browser.test.ts",
  "src/pointer/edit.browser.test.ts",
  "src/ui/app.browser.test.ts",
  "src/ui/dialog.browser.test.ts",
  "src/ui/export.browser.test.ts",
  "src/ui/inspector.browser.test.ts",
  "src/ui/layout.browser.test.ts",
  "src/ui/layers.browser.test.ts",
  "src/ui/paint.browser.test.ts",
  "src/ui/palette.browser.test.ts",
  "src/ui/shortcuts.browser.test.ts",
  "src/ui/style.browser.test.ts",
  "src/ui/toolbar.browser.test.ts",
  "src/ui/widths.browser.test.ts",
  "src/ui/zoom-bar.browser.test.ts",
];
const webkitOnly = [
  "src/pointer/hit.browser.test.ts",
  "src/pointer/track.browser.test.ts",
  "docs/snippets/**/*.browser.test.ts",
];

// Chromium sends each input event of userEvent only after the next frame (60 per second); without the limit
// the frames come as fast as the page draws them.
// On a Mac, the GPU (Metal): headless Chromium draws with SwiftShader on the CPU otherwise
const gpu =
  process.platform === "darwin"
    ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]
    : [];
const wsEndpoint = process.env.PW_TEST_CONNECT_WS_ENDPOINT;
const chromium = {
  browser: "chromium" as const,
  provider: playwright(
    wsEndpoint
      ? { connectOptions: { wsEndpoint } }
      : { launchOptions: { args: ["--disable-frame-rate-limit", ...gpu] } },
  ),
};

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^path2draw\/ui$/,
        replacement: fileURLToPath(new URL("./src/ui.ts", import.meta.url)),
      },
      {
        find: /^path2draw$/,
        replacement: fileURLToPath(new URL("./src/index.ts", import.meta.url)),
      },
    ],
  },
  test: {
    include: ["src/**/*.browser.test.ts", "docs/snippets/**/*.browser.test.ts"],
    setupFiles: ["./testing/browser-setup.ts"],
    provide: { updateGolden: process.env.UPDATE_GOLDEN === "1" },
    fileParallelism: false,
    reporters: ["default", "path2draw-testing/e2e-limit-reporter"],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: wsEndpoint
        ? [chromium]
        : pickBrowsers([
            chromium,
            { browser: "webkit", include: [...webkitAndFirefox, ...webkitOnly] },
            { browser: "firefox", include: webkitAndFirefox },
          ]),
    },
  },
});
