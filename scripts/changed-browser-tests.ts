import { execFileSync } from "node:child_process";
import { globSync } from "node:fs";
import { resolve } from "node:path";

const RUNS_IN_EVERY_BROWSER = /^(crates\/|packages\/path2draw\/src\/wasm\/)/;

/** The tests that a pull request adds or changes, or `all` when it changes what the module does in a browser */
export function changedBrowserTests(diff: string, all: string[] = []): string[] {
  const fields = diff.split("\0");
  const tests: string[] = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const status = fields[i];
    const file = fields[i + 1];
    if (file && RUNS_IN_EVERY_BROWSER.test(file)) return all;
    if (status !== "A" && status !== "M" && status !== "T") continue;
    if (
      file === "demo/main.browser.test.ts" ||
      ((file?.startsWith("demo/examples/") || file?.startsWith("demo/testing/pages/")) &&
        file.endsWith(".browser.test.ts"))
    ) {
      tests.push(file.slice("demo/".length));
    }
  }
  return tests;
}

if (import.meta.main) {
  const diff = execFileSync(
    "git",
    ["diff", "--name-status", "-z", "--no-renames", "HEAD^1", "HEAD"],
    { encoding: "utf8" },
  );
  const demo = resolve(import.meta.dirname, "../demo");
  const all = globSync(["main.browser.test.ts", "{examples,testing/pages}/**/*.browser.test.ts"], {
    cwd: demo,
  });
  console.log(JSON.stringify(changedBrowserTests(diff, all)));
}
