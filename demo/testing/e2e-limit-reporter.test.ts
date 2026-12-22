import { afterEach, beforeEach, expect, it, vi } from "vitest";
// @ts-expect-error the reporter has no types
import E2eLimitReporter from "./e2e-limit-reporter.mjs";

const project = { name: "webkit" };
const testCase = { options: { mode: "run" }, result: () => ({ state: "passed" }) };
const file = (name: string, tests: number) => ({
  project,
  moduleId: name,
  children: { allTests: () => Array.from({ length: tests }, () => testCase) },
  diagnostic: () => ({ duration: 1000 }),
  state: () => "passed",
  errors: () => [],
});

const first = file("a.browser.test.ts", 10);
const second = file("b.browser.test.ts", 10);
let printed: string[];
let exitCode: typeof process.exitCode;
const output = () => printed.join("\n");

function startRun() {
  const reporter = new E2eLimitReporter();
  reporter.onInit();
  reporter.onTestRunStart([first, second]);
  return reporter;
}

beforeEach(() => {
  exitCode = process.exitCode;
  printed = [];
  vi.useFakeTimers();
  vi.stubEnv("GITHUB_STEP_SUMMARY", "");
  vi.stubEnv("E2E_START_LIMIT_SECONDS", "60");
  vi.stubEnv("E2E_BUDGET_FIXED_SECONDS", "10");
  vi.stubEnv("E2E_BUDGET_SECONDS_PER_TEST", "0.5");
  vi.spyOn(console, "log").mockImplementation((line) => printed.push(String(line)));
  vi.spyOn(process, "exit").mockImplementation((() => {}) as typeof process.exit);
});

afterEach(() => {
  process.exitCode = exitCode;
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("does not count a slow start of the browser in the budget", () => {
  const reporter = startRun();
  vi.advanceTimersByTime(40_000);
  reporter.onTestModuleCollected(first);
  vi.advanceTimersByTime(14_000);
  reporter.onTestModuleEnd(first);
  reporter.onTestRunEnd();
  expect(process.exit).not.toHaveBeenCalled();
  expect(process.exitCode).toBe(exitCode);
  expect(output()).toContain("E2E time: 14.0 s of the budget 15.0 s");
  expect(output()).toContain("after a start of 40.0 s");
});

it("fails at the budget once the tests run, and names the files that did not finish", () => {
  const reporter = startRun();
  vi.advanceTimersByTime(40_000);
  reporter.onTestModuleCollected(first);
  reporter.onTestModuleEnd(first);
  reporter.onTestModuleCollected(second);
  vi.advanceTimersByTime(19_000);
  expect(output()).toBe("");
  vi.advanceTimersByTime(2_000);
  expect(process.exitCode).toBe(1);
  expect(process.exit).toHaveBeenCalled();
  expect(output()).toContain("E2E time budget 20.0 s (10 s + 0.5 s × 20 tests) reached");
  expect(output()).toContain("- |webkit| b.browser.test.ts");
});

it("fails when no file starts within the limit of the start, and says that no test is slow", () => {
  startRun();
  vi.advanceTimersByTime(61_000);
  expect(process.exitCode).toBe(1);
  expect(process.exit).toHaveBeenCalled();
  expect(output()).toContain("No test file started within E2E_START_LIMIT_SECONDS (60 s)");
  expect(output()).toContain("Finished files: 0");
});

it("starts the clock at a file that failed to load, which is never collected", () => {
  const reporter = startRun();
  reporter.onTestModuleEnd(first);
  vi.advanceTimersByTime(11_000);
  expect(output()).toContain("E2E time budget 10.0 s (10 s + 0.5 s × 0 tests) reached");
});
