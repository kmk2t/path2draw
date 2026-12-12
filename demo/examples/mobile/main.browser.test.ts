import { describe, expect, it } from "vitest";
import { button, drag, frames, isDark, isWhite, openPage } from "../../testing/page.ts";
import html from "./index.html?raw";

describe("the page mobile", () => {
  it("has the settings of a touch page, and draw sets touch-action on the canvas", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    const touchActionOfThePage = canvas.style.touchAction;
    await import("./main.ts");
    await frames();

    const meta = new DOMParser()
      .parseFromString(html, "text/html")
      .querySelector('meta[name="viewport"]');
    expect(meta?.getAttribute("content")).toContain("width=device-width, initial-scale=1");
    expect(canvas.getBoundingClientRect().width).toBeGreaterThan(100);
    expect(canvas.clientWidth / canvas.clientHeight).toBeCloseTo(4 / 3, 1);
    expect([touchActionOfThePage, canvas.style.touchAction]).toEqual(["", "none"]);
    const style = getComputedStyle(canvas);
    expect(style.userSelect || style.webkitUserSelect).toBe("none");
    for (const id of ["pen", "eraser", "undo", "redo", "clear"]) {
      const { width, height } = button(id).getBoundingClientRect();
      expect(Math.min(width, height), id).toBeGreaterThanOrEqual(44);
      expect(getComputedStyle(button(id)).touchAction, id).toBe("manipulation");
    }
  });

  it("draws with a finger, and the eraser reaches farther for a finger than for a mouse", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts?second-visit");
    await frames();
    expect(button("clear").disabled).toBe(true);

    await drag(
      canvas,
      [
        [100, 150],
        [200, 150],
        [300, 150],
      ],
      { pointerType: "touch" },
    );
    expect(isDark(canvas, 200, 150)).toBe(true);
    expect(button("clear").disabled).toBe(false);

    button("eraser").click();
    expect(button("eraser").getAttribute("aria-pressed")).toBe("true");
    expect(button("pen").getAttribute("aria-pressed")).toBe("false");
    await drag(canvas, [[200, 170]], { pointerType: "mouse" }); // 20 units away: out of reach of 8
    expect(isDark(canvas, 200, 150)).toBe(true);
    await drag(canvas, [[200, 170]], { pointerType: "touch" }); // within the 24 for a finger
    expect(isWhite(canvas, 200, 150)).toBe(true);

    button("undo").click();
    await frames();
    expect(isDark(canvas, 200, 150)).toBe(true);
    button("pen").click();
    button("redo").click();
    button("undo").click();
    await frames();
    expect(isDark(canvas, 200, 150)).toBe(true);
    button("clear").click();
    await frames();
    expect(isWhite(canvas, 200, 150)).toBe(true);
  });
});
