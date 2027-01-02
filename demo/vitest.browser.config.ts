import { globSync, readFileSync } from "node:fs";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import { tracingCommands } from "./testing/block-tracing.ts";
import { pickBrowsers } from "./testing/browsers.ts";
import { reduceMotion } from "./testing/reduce-motion.ts";

const testsOf = (pages: string[]) =>
  pages.map((page) => `{examples,testing/pages}/${page}/*.browser.test.ts`);
const top = "main.browser.test.ts";
const changedFiles = process.env.PATH2DRAW_BROWSER_TEST_FILES;
const changed = changedFiles
  ? (JSON.parse(readFileSync(changedFiles, "utf8")) as string[] | null)
  : null;
const changedInclude = changed?.map((file) => file.replace(/[\\()[\]{}*?!+@|]/g, "\\$&"));
const webkitAndFirefox = testsOf([
  "zoom-and-resize",
  "infinite-canvas",
  "open-in-dialog",
  "export-and-upload",
  "pen",
  "edit",
  "text",
  "images",
  "effects",
  "animate",
  "app",
  "app-toolbar",
  "app-layers",
  "app-inspector",
  "app-keys",
  "app-zoom",
  "app-theme",
  "app-trace",
  "app-animate",
  "room",
]);
const webkitOnly = testsOf([
  "save-and-restore",
  "annotate-image",
  "tools",
  "eraser",
  "color-and-width",
  "selection",
  "groups",
  "trace",
  "paths",
  "export",
  "history",
  "errors",
  "custom-tool",
  "mobile",
  "accessibility",
  "app-own-tool",
]);
const readme = "readme/*.browser.test.ts";

// A test of speed measures, so its file runs alone, after the others
type BrowserName = "chromium" | "webkit" | "firefox";
const allFiles = globSync([top, "{examples,readme,testing/pages}/**/*.browser.test.ts"], {
  cwd: import.meta.dirname,
});
const speedFiles = allFiles.filter((file) =>
  /testing\/speed\.ts"|\bbestTraceMs\b/.test(readFileSync(new URL(file, import.meta.url), "utf8")),
);
const otherFiles = allFiles.filter((file) => !speedFiles.includes(file));
const speedFilesAlone = <T extends { browser: BrowserName }>(instance: T) => [
  { ...instance, exclude: speedFiles },
  {
    ...instance,
    name: `${instance.browser}, one at a time`,
    exclude: otherFiles,
    fileParallelism: false,
  },
];
// The runners of CI have 4 CPUs: one is left for Vite and the browser's own process
const PAGES_AT_ONCE = 3;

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
  test: {
    include: changedInclude ?? [top, "{examples,readme,testing/pages}/**/*.browser.test.ts"],
    setupFiles: ["./testing/browser-setup.ts"],
    provide: { updateGolden: process.env.UPDATE_GOLDEN === "1" },
    maxWorkers: PAGES_AT_ONCE,
    reporters: ["default", "./testing/e2e-limit-reporter.mjs"],
    browser: {
      enabled: true,
      commands: { ...tracingCommands, reduceMotion },
      headless: true,
      viewport: { width: 1280, height: 800 },
      provider: playwright(),
      instances: (wsEndpoint
        ? [chromium]
        : pickBrowsers([
            chromium,
            {
              browser: "webkit" as const,
              include: changedInclude ?? [top, ...webkitAndFirefox, ...webkitOnly, readme],
            },
            { browser: "firefox" as const, include: changedInclude ?? [top, ...webkitAndFirefox] },
          ])
      ).flatMap(speedFilesAlone),
    },
  },
});
