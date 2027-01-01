import { draw, penTool } from "path2draw";
import { describe, expect, it } from "vitest";
import { bitmapOf, expectedBitmap } from "../../testing/bitmap-size.ts";
import { drag, frames, isDark, isWhite, uncaptured } from "../../testing/page.ts";
import { later } from "../../testing/ui.ts";

function board(canvasCss: string, parentCss = "", options: { maxPixelRatio?: number } = {}) {
  const parent = document.createElement("div");
  parent.style.cssText = parentCss;
  const canvas = uncaptured(document.createElement("canvas"));
  canvas.style.cssText = `display:block;${canvasCss}`;
  parent.append(canvas);
  document.body.append(parent);
  const drawing = draw(canvas, {
    width: 800,
    height: 600,
    background: "#fff",
    tool: penTool({ lineWidth: 8 }),
    ...options,
  });
  later(() => {
    drawing.destroy();
    parent.remove();
  });
  return { canvas, drawing };
}

describe("the bitmap of the canvas follows the box the browser shows", () => {
  it("is the size of the shown box when the CSS size has a fraction", async () => {
    const { canvas } = board("width:300.4px;height:200.7px");
    await frames();
    expect(bitmapOf(canvas)).toEqual(await expectedBitmap(canvas));
  });

  it("is the size of the shown box when the box is not a whole number of CSS pixels at the ratio", async () => {
    const { canvas } = board("width:300.4px;height:200.7px", "zoom:1.25");
    await frames();
    expect(bitmapOf(canvas)).toEqual(await expectedBitmap(canvas));
  });

  it("follows the box when the size changes", async () => {
    const { canvas } = board("width:300.4px;height:200.7px", "zoom:1.25");
    await frames();
    canvas.style.width = "420.6px";
    canvas.style.height = "315.2px";
    await frames();
    expect(bitmapOf(canvas)).toEqual(await expectedBitmap(canvas));
  });

  it("is smaller by the ratio of maxPixelRatio to the device pixel ratio when maxPixelRatio is lower", async () => {
    const maxPixelRatio = 0.5;
    expect(maxPixelRatio).toBeLessThan(window.devicePixelRatio);
    const { canvas } = board("width:300.4px;height:200.7px", "zoom:1.25", { maxPixelRatio });
    await frames();
    expect(bitmapOf(canvas)).toEqual(await expectedBitmap(canvas, maxPixelRatio));
    const [full, fullHeight] = await expectedBitmap(canvas);
    expect(canvas.width).toBeLessThan(full);
    // The numbers, not the formula of expectedBitmap: at the device pixel ratio 1 the cap halves the device pixel box
    if (
      window.devicePixelRatio === 1 &&
      "devicePixelContentBoxSize" in ResizeObserverEntry.prototype
    ) {
      expect(bitmapOf(canvas)).toEqual([Math.round(full * 0.5), Math.round(fullHeight * 0.5)]);
    }
  });

  it("does not let a canvas without a CSS size grow when its bitmap is larger than the box", async () => {
    // The page zoom of 1.25 makes the shown box 1.25 times its CSS size in device pixels, so the bitmap is larger
    // than the CSS size, and a canvas without a CSS size is shown at the size of its bitmap
    const { canvas } = board("", "zoom:1.25");
    await frames(6);
    const settled = [canvas.width, canvas.height, canvas.clientWidth, canvas.clientHeight];
    await frames(6);
    expect([canvas.width, canvas.height, canvas.clientWidth, canvas.clientHeight]).toEqual(settled);
    expect(canvas.clientWidth).toBe(300);
    expect(canvas.clientHeight).toBe(150);
  });

  it("does not change when a parent has a CSS transform", async () => {
    const plain = board("width:300.4px;height:200.7px", "zoom:1.25");
    const scaled = board(
      "width:300.4px;height:200.7px",
      "zoom:1.25;transform:scale(0.5);transform-origin:0 0",
    );
    await frames();
    expect(bitmapOf(scaled.canvas)).toEqual(bitmapOf(plain.canvas));
    expect(bitmapOf(scaled.canvas)).toEqual(await expectedBitmap(scaled.canvas));
  });

  it("draws the line where the pointer was pressed after the size changed", async () => {
    const { canvas } = board("width:300.4px;height:225.3px", "zoom:1.25");
    await frames();
    canvas.style.width = "400.6px";
    canvas.style.height = "300.2px";
    await frames();
    await drag(canvas, [
      [200, 300],
      [600, 300],
    ]);
    expect(isDark(canvas, 400, 300)).toBe(true);
    expect(isWhite(canvas, 400, 100)).toBe(true);
  });
});
// 時間を測るための一時的な行
