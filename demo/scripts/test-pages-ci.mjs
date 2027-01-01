import { spawnSync } from "node:child_process";

const secondsPerTest = new Map([
  ["chromium", "0.07"],
  ["webkit", "0.24"],
  ["firefox", "0.21"],
]);
// The files that a pull request changed can all be of the app, whose tests take longer than most:
// the 17 files of one took 0.10 s for each test on a cloud machine of 4 CPUs, before and after it
if (process.env.PATH2DRAW_BROWSER_TEST_FILES) secondsPerTest.set("chromium", "0.15");
const browsers = process.env.PATH2DRAW_BROWSERS?.split(",") ?? [...secondsPerTest.keys()];

for (const browser of browsers) {
  const budget = secondsPerTest.get(browser);
  if (!budget) throw new Error(`Unknown browser: ${browser}`);

  const result = spawnSync("bun", ["run", "test:pages"], {
    stdio: "inherit",
    env: {
      ...process.env,
      PATH2DRAW_BROWSERS: browser,
      E2E_START_LIMIT_SECONDS: "60",
      E2E_BUDGET_FIXED_SECONDS: "10",
      E2E_BUDGET_SECONDS_PER_TEST: budget,
      E2E_TEST_LIMIT_SECONDS: "6",
      E2E_FILE_LIMIT_SECONDS: "25",
    },
  });
  if (result.error) throw result.error;
  if (result.signal) process.exit(1);
  if (result.status !== 0) process.exitCode = 1;
}
