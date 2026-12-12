import { describe, expect, it } from "vitest";
import { button, fire, frames, isDark, isWhite, openPage } from "../../testing/page.ts";
import html from "./index.html?raw";

describe("the page custom-tool", () => {
  it("shows the circle as a preview while dragging, and adds the last one as one undo step", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    await frames();
    expect(button("undo").disabled).toBe(true);

    fire(canvas, "pointerdown", 200, 200);
    fire(canvas, "pointermove", 260, 200);
    await frames();
    expect(isDark(canvas, 260, 200)).toBe(true); // the preview, a circle of radius 60
    expect(button("undo").disabled).toBe(true); // not in the drawing yet

    fire(canvas, "pointermove", 300, 200);
    fire(canvas, "pointerup", 300, 200);
    await frames();
    expect(isDark(canvas, 300, 200)).toBe(true); // the added circle, radius 100
    expect(isDark(canvas, 200, 100)).toBe(true);
    expect(isWhite(canvas, 260, 200)).toBe(true); // the first preview is gone
    expect(isWhite(canvas, 200, 200)).toBe(true); // a circle, not a disc
    expect(button("undo").disabled).toBe(false);

    button("undo").click();
    await frames();
    expect(isWhite(canvas, 300, 200)).toBe(true);
    expect(button("undo").disabled).toBe(true);
  });

  it("ignores a move or a release that follows no press", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts?second-visit");
    fire(canvas, "pointermove", 300, 200);
    fire(canvas, "pointerup", 300, 200);
    await frames();
    expect(isWhite(canvas, 300, 200)).toBe(true);
    expect(button("undo").disabled).toBe(true);
  });
});
