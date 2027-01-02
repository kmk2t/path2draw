import { describe, expect, it } from "vitest";
import { changedBrowserTests } from "./changed-browser-tests.ts";

describe("changed browser tests", () => {
  it("selects added and modified browser tests and preserves literal filenames", () => {
    const path = "examples/my page/main [effect] $&.browser.test.ts";
    expect(
      changedBrowserTests(["A", `demo/${path}`, "M", "demo/main.browser.test.ts", ""].join("\0")),
    ).toEqual([path, "main.browser.test.ts"]);
  });

  it("selects the tests of the pages that are documents now", () => {
    expect(changedBrowserTests("A\0demo/testing/pages/agent/main.browser.test.ts\0")).toEqual([
      "testing/pages/agent/main.browser.test.ts",
    ]);
  });

  it("selects the test of the README heading maker", () => {
    expect(changedBrowserTests("M\0demo/readme/main.browser.test.ts\0")).toEqual([
      "readme/main.browser.test.ts",
    ]);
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

  it("leaves the selection to the browsers when the Rust code or what loads it changes", () => {
    for (const file of ["crates/path2draw/src/lib.rs", "packages/path2draw/src/wasm/module.ts"]) {
      expect(changedBrowserTests(`M\0README.md\0D\0${file}\0`)).toBeNull();
    }
    expect(changedBrowserTests("M\0packages/path2draw/src/index.ts\0")).toEqual([]);
  });

  it("does not select deleted browser tests", () => {
    expect(changedBrowserTests("D\0demo/examples/app/main.browser.test.ts\0")).toEqual([]);
  });
});
