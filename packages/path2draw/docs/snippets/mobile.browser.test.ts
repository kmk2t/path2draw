import { describe, expect, it } from "vitest";
import { board, button, drag, frames, isDark, isWhite, page } from "../../testing/docs-page.ts";
import mobileHtml from "./mobile.html?raw";

describe("recipes", () => {
  it("mobile: the page styles are in effect, draw (not the page) sets touch-action on the canvas, and a finger draws", async () => {
    page(mobileHtml);
    const canvas = board();
    const touchActionFromThePage = canvas.style.touchAction;
    // colocation-ignore: mobile.html has no script of its own: it is the page of quick-start.ts, which it loads as main.ts
    await import("./quick-start.ts");
    await frames();

    const rect = canvas.getBoundingClientRect();
    expect(rect.width).toBeGreaterThan(100);
    expect(canvas.clientWidth / canvas.clientHeight).toBeCloseTo(4 / 3, 1);
    expect([touchActionFromThePage, canvas.style.touchAction]).toEqual(["", "none"]);
    const style = getComputedStyle(canvas);
    expect(style.userSelect || style.webkitUserSelect).toBe("none");
    const undo = button("undo").getBoundingClientRect();
    expect(Math.min(undo.width, undo.height)).toBeGreaterThanOrEqual(44);
    expect(getComputedStyle(button("undo")).touchAction).toBe("manipulation");
    const meta = new DOMParser()
      .parseFromString(mobileHtml, "text/html")
      .querySelector('meta[name="viewport"]');
    expect(meta?.getAttribute("content")).toBe("width=device-width, initial-scale=1");

    await drag(
      [
        [100, 150],
        [200, 150],
        [300, 150],
      ],
      { pointerType: "touch" },
    );
    expect(isDark(200, 150)).toBe(true);
    button("undo").click();
    await frames();
    expect(isWhite(200, 150)).toBe(true);
  });
});
