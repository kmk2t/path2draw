import { describe, expect, it } from "vitest";
import { button, drag, frames, isDark, isWhite, openPage } from "../../testing/page.ts";
import html from "./index.html?raw";

describe("the page zoom-and-resize", () => {
  it("draws where the pointer is when zoomed in, and shows the line smaller in its place at 100%", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    expect(button("zoom-out").disabled).toBe(true);
    button("zoom-in").click();
    button("zoom-in").click(); // 1.5625, around the middle: the view starts at (144, 108)
    expect(button("reset").textContent).toBe("156%");
    expect(button("zoom-out").disabled).toBe(false);
    await drag(canvas, [
      [300, 400],
      [500, 400],
    ]);
    expect(isDark(canvas, 400, 400)).toBe(true);
    expect(button("undo").disabled).toBe(false);
    button("reset").click();
    await frames();
    expect(button("reset").textContent).toBe("100%");
    expect(isWhite(canvas, 400, 400)).toBe(true);
    expect(isDark(canvas, 144 + 400 / 1.5625, 108 + 400 / 1.5625)).toBe(true);
  });
});
