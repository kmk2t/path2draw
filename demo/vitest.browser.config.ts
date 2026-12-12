import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import { pickBrowsers } from "./testing/browsers.ts";

const testsOf = (pages: string[]) => pages.map((page) => `examples/${page}/*.browser.test.ts`);
// The tests of these example pages run in WebKit and Firefox too: what the browsers do differently with
// the pointer, the keys and the layout of the app.
const webkitAndFirefox = testsOf([
  "zoom-and-resize",
  "open-in-dialog",
  "export-and-upload",
  "pen",
  "edit",
  "app",
  "app-toolbar",
  "app-layers",
  "app-inspector",
  "app-keys",
  "app-zoom",
]);
// These in WebKit too (Safari draws and hit-tests on its own); the others only in Chromium.
const webkitOnly = testsOf([
  "save-and-restore",
  "annotate-image",
  "tools",
  "eraser",
  "color-and-width",
  "selection",
  "paths",
  "export",
  "history",
  "errors",
  "custom-tool",
  "mobile",
  "accessibility",
  "app-own-tool",
]);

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

// path2draw and path2draw/ui are the built package (dist/), through the workspace, as the site uses them.
export default defineConfig({
  test: {
    include: ["examples/**/*.browser.test.ts"],
    setupFiles: ["./testing/browser-setup.ts"],
    provide: { updateGolden: process.env.UPDATE_GOLDEN === "1" },
    fileParallelism: false,
    reporters: ["default", "./testing/e2e-limit-reporter.mjs"],
    browser: {
      enabled: true,
      headless: true,
      // The example pages are laid out for a window of a laptop
      viewport: { width: 1280, height: 800 },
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
