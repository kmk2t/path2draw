import { describe, expect, it } from "vitest";
import { changedBrowserTests } from "./changed-browser-tests.ts";

describe("changed browser tests", () => {
  it("selects added and modified browser tests and preserves literal filenames", () => {
    const path = "examples/my page/main [effect] $&.browser.test.ts";
    expect(
      changedBrowserTests(["A", `demo/${path}`, "M", "demo/main.browser.test.ts", ""].join("\0")),
    ).toEqual([path, "main.browser.test.ts"]);
  });

  it("selects nothing when only other files change", () => {
    expect(
      changedBrowserTests(
        ["M", "demo/examples/app/main.ts", "A", "demo/testing/helper.browser.test.ts", ""].join(
          "\0",
        ),
      ),
    ).toEqual([]);
  });

  it("does not select deleted browser tests", () => {
    expect(changedBrowserTests("D\0demo/examples/app/main.browser.test.ts\0")).toEqual([]);
  });
});
