// vitest.cancelCurrentRun() is not used: in browser mode it does not stop files that are already dispatched.
import { appendFileSync } from "node:fs";
import { relative } from "node:path";

const SHOW_MAX = 30;
const FLUSH_DELAY_MS = 200;

const seconds = (name) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : 0;
};

export default class E2eLimitReporter {
  #timer;
  #initAt = 0;
  #startedAt;
  #startLimit = seconds("E2E_START_LIMIT_SECONDS");
  #fixed = seconds("E2E_BUDGET_FIXED_SECONDS");
  #perTest = seconds("E2E_BUDGET_SECONDS_PER_TEST");
  #testLimit = seconds("E2E_TEST_LIMIT_SECONDS");
  #fileLimit = seconds("E2E_FILE_LIMIT_SECONDS");
  #tests = 0;
  #specs = new Map();
  #collected = new Set();
  #ended = new Map();
  #slowTests = [];
  #slowFiles = [];
  #stopped = false;

  onInit() {
    this.#initAt = performance.now();
    if (this.#startLimit) {
      this.#timer = setTimeout(() => this.#stop(this.#noStartText()), this.#startLimit * 1000);
    }
  }

  onTestRunStart(specifications) {
    for (const spec of specifications) {
      this.#specs.set(
        key(spec.project.name, spec.moduleId),
        label(spec.project.name, spec.moduleId),
      );
    }
  }

  onTestModuleCollected(testModule) {
    const k = key(testModule.project.name, testModule.moduleId);
    if (this.#collected.has(k)) return;
    this.#collected.add(k);
    this.#startBudgetClockOnce();
    for (const test of testModule.children.allTests()) {
      if (test.options.mode !== "skip" && test.options.mode !== "todo") this.#tests += 1;
    }
    this.#arm();
  }

  onTestCaseResult(testCase) {
    const ms = testCase.diagnostic()?.duration ?? 0;
    if (this.#testLimit && ms > this.#testLimit * 1000) {
      this.#slowTests.push(
        `${label(testCase.project.name, testCase.module.moduleId)} > ${testCase.fullName}: ${sec(ms)}`,
      );
    }
  }

  onTestModuleEnd(testModule) {
    // A file that failed to load is never collected
    this.#startBudgetClockOnce();
    this.#ended.set(key(testModule.project.name, testModule.moduleId), testModule);
    const ms = testModule.diagnostic().duration;
    if (this.#fileLimit && ms > this.#fileLimit * 1000) {
      this.#slowFiles.push(`${label(testModule.project.name, testModule.moduleId)}: ${sec(ms)}`);
    }
  }

  onTestRunEnd() {
    clearTimeout(this.#timer);
    if (this.#stopped) return;
    const lines = [];
    if (this.#budget() && this.#startedAt !== undefined) {
      lines.push(
        `E2E time: ${sec(performance.now() - this.#startedAt)} of the budget ${this.#budgetText()}, after a start of ${sec(this.#startedAt - this.#initAt)}.`,
      );
    }
    const over = [];
    if (this.#slowTests.length > 0) {
      over.push(
        `Tests over E2E_TEST_LIMIT_SECONDS (${this.#testLimit} s):`,
        ...list(this.#slowTests),
      );
    }
    if (this.#slowFiles.length > 0) {
      over.push(
        `Files over E2E_FILE_LIMIT_SECONDS (${this.#fileLimit} s):`,
        ...list(this.#slowFiles),
      );
    }
    if (over.length > 0) {
      const head =
        "E2E time limit of one test or one file reached; the run fails. Make them faster.";
      console.log(`\n::error title=E2E time limit::${head}`);
      lines.push(head, ...over);
      process.exitCode = 1;
    }
    if (lines.length === 0) return;
    console.log(`\n${lines.join("\n")}`);
    summary(lines);
  }

  #startBudgetClockOnce() {
    if (this.#startedAt !== undefined) return;
    this.#startedAt = performance.now();
    clearTimeout(this.#timer);
    this.#arm();
  }

  #budget() {
    if (!this.#fixed && !this.#perTest) return 0;
    return this.#fixed + this.#perTest * this.#tests;
  }

  #budgetText() {
    return `${this.#budget().toFixed(1)} s (${this.#fixed} s + ${this.#perTest} s × ${this.#tests} tests)`;
  }

  #budgetReachedText() {
    return (
      `E2E time budget ${this.#budgetText()} reached; the run fails. ` +
      "Make the tests faster (the budget grows with the number of tests, see CONTRIBUTING.md)."
    );
  }

  #noStartText() {
    return (
      `No test file started within E2E_START_LIMIT_SECONDS (${this.#startLimit} s); the run fails. ` +
      "The browser or Vite did not start: no test is slow."
    );
  }

  #arm() {
    const budget = this.#budget();
    if (!budget || this.#stopped) return;
    clearTimeout(this.#timer);
    const left = this.#startedAt + budget * 1000 - performance.now();
    this.#timer = setTimeout(() => this.#stop(this.#budgetReachedText()), Math.max(0, left));
  }

  #stop(reason) {
    if (this.#stopped) return;
    this.#stopped = true;
    let passed = 0;
    let skippedInDone = 0;
    const failedTests = [];
    for (const mod of this.#ended.values()) {
      const tests = [...mod.children.allTests()];
      if (mod.state() === "failed" && !tests.some((t) => t.result().state === "failed")) {
        failedTests.push({
          name: `${label(mod.project.name, mod.moduleId)} (failed to load)`,
          message: errorText(mod.errors()),
        });
      }
      for (const test of tests) {
        const result = test.result();
        if (result.state === "passed") passed += 1;
        else if (result.state === "failed")
          failedTests.push({ name: test.fullName, message: errorText(result.errors) });
        else skippedInDone += 1;
      }
    }
    const notRun = [...this.#specs].filter(([k]) => !this.#ended.has(k)).map(([, file]) => file);
    const head =
      `${reason} ` +
      `Finished files: ${this.#ended.size} ` +
      `(${passed} passed, ${failedTests.length} failed, ${skippedInDone} skipped). ` +
      `Files that did not finish: ${this.#specs.size === 0 ? "all (the run had not started)" : notRun.length}.`;
    const lines = [head];
    if (failedTests.length > 0) {
      lines.push("", "Failed tests:");
      for (const f of failedTests.slice(0, SHOW_MAX))
        lines.push(`- ${f.name}${f.message ? `: ${f.message}` : ""}`);
    }
    if (notRun.length > 0) lines.push("", "Files that did not finish:", ...list(notRun));
    console.log(`\n::error title=E2E time budget::${head}`);
    console.log(lines.join("\n"));
    summary(lines);
    process.exitCode = 1;
    setTimeout(() => process.exit(), FLUSH_DELAY_MS);
  }
}

function list(items) {
  const lines = items.slice(0, SHOW_MAX).map((item) => `- ${item}`);
  if (items.length > SHOW_MAX) lines.push(`- and ${items.length - SHOW_MAX} more`);
  return lines;
}

function summary(lines) {
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### E2E time\n\n${lines.join("\n")}\n\n`);
}

function sec(ms) {
  return `${(ms / 1000).toFixed(1)} s`;
}

function label(project, file) {
  return `${project ? `|${project}| ` : ""}${relative(process.cwd(), file)}`;
}

function key(project, file) {
  return `${project}\u0000${file}`;
}

function errorText(errors) {
  const first = errors?.[0];
  return first?.message ? String(first.message).split("\n")[0] : "";
}
