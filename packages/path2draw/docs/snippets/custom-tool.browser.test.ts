import { describe, expect, it } from "vitest";
import { fire, frames, isDark, isWhite, page } from "../../testing/docs-page.ts";

describe("README examples", () => {
  it("custom-tool: the preview follows the pointer, add keeps the last circle", async () => {
    page();
    await import("./custom-tool.ts");
    await frames();
    fire("pointerdown", 200, 200);
    fire("pointermove", 260, 200);
    await frames();
    expect(isDark(260, 200)).toBe(true); // the preview, a circle of radius 60
    fire("pointermove", 300, 200);
    fire("pointerup", 300, 200);
    await frames();
    expect(isDark(300, 200)).toBe(true); // the added circle, radius 100
    expect(isWhite(260, 200)).toBe(true); // the first preview is gone
  });
});
