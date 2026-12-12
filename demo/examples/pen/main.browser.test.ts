import { describe, expect, it } from "vitest";
import { button, drag, frames, isDark, isWhite, openPage } from "../../testing/page.ts";
import html from "./index.html?raw";

describe("the page pen", () => {
  it("draws with the pen, undoes, redoes, erases, and Clear is one undo step", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    // The page does not disable them itself: the script does, when there is nothing to undo
    expect(button("undo").disabled).toBe(false);
    await import("./main.ts");
    await frames();
    expect(isWhite(canvas, 200, 150)).toBe(true);
    expect([button("undo").disabled, button("redo").disabled, button("clear").disabled]).toEqual([
      true,
      true,
      true,
    ]);

    await drag(canvas, [
      [100, 150],
      [200, 150],
      [300, 150],
    ]);
    expect(isDark(canvas, 200, 150)).toBe(true);
    expect(button("undo").disabled).toBe(false);

    button("undo").click();
    await frames();
    expect(isWhite(canvas, 200, 150)).toBe(true);
    expect([button("undo").disabled, button("redo").disabled]).toEqual([true, false]);

    button("redo").click();
    await frames();
    expect(isDark(canvas, 200, 150)).toBe(true);

    button("eraser").click();
    expect(button("eraser").getAttribute("aria-pressed")).toBe("true");
    expect(button("pen").getAttribute("aria-pressed")).toBe("false");
    await drag(canvas, [
      [190, 140],
      [210, 160],
    ]);
    expect(isWhite(canvas, 200, 150)).toBe(true);
    button("undo").click();
    await frames();
    expect(isDark(canvas, 200, 150)).toBe(true);

    button("pen").click();
    await drag(canvas, [
      [100, 300],
      [300, 300],
    ]);
    expect(isDark(canvas, 200, 300)).toBe(true);

    button("clear").click();
    await frames();
    expect([isWhite(canvas, 200, 150), isWhite(canvas, 200, 300)]).toEqual([true, true]);
    expect(button("clear").disabled).toBe(true);
    button("undo").click();
    await frames();
    expect([isDark(canvas, 200, 150), isDark(canvas, 200, 300)]).toEqual([true, true]);
  });

  it("draws in the color of the color input", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts?second-visit");
    const color = document.querySelector<HTMLInputElement>("#color") as HTMLInputElement;
    color.value = "#e03131";
    color.dispatchEvent(new Event("input", { bubbles: true }));
    await drag(canvas, [
      [100, 150],
      [300, 150],
    ]);
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const k = canvas.width / 800;
    const [r, g, b] = ctx.getImageData(Math.round(200 * k), Math.round(150 * k), 1, 1).data;
    expect([(r ?? 0) > 180, (g ?? 255) < 100, (b ?? 255) < 100]).toEqual([true, true, true]);
  });
});
