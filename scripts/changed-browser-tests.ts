import { execFileSync } from "node:child_process";

export function changedBrowserTests(diff: string): string[] {
  const fields = diff.split("\0");
  const tests: string[] = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const status = fields[i];
    const file = fields[i + 1];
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
    ["diff", "--name-status", "-z", "--no-renames", "HEAD^1", "HEAD", "--", "demo"],
    { encoding: "utf8" },
  );
  console.log(JSON.stringify(changedBrowserTests(diff)));
}
