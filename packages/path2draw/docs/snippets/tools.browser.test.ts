import { describe, expect, it } from "vitest";
import { around, drag, frames, page } from "../../testing/docs-page.ts";

describe("README examples", () => {
  it("tools: every tool can be assigned, and null leaves the canvas alone", async () => {
    page();
    await import("./tools.ts");
    await frames();
    await drag([
      [100, 100],
      [300, 100],
    ]);
    expect(around(200, 100).every((c) => c[3] === 0)).toBe(true); // no background: nothing was drawn
  });
});
