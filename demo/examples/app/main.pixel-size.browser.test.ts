import { describe, expect, it } from "vitest";
import { frames, setup } from "../../testing/app-main-mount.ts";
import { bitmapOf, expectedBitmap } from "../../testing/bitmap-size.ts";
import { later } from "../../testing/ui.ts";

const zoomPage = (): void => {
  document.body.style.zoom = "1.25";
  later(() => {
    document.body.style.zoom = "";
  });
};

describe("mountDrawingApp sizes the bitmap of its canvas to the box the browser shows", () => {
  it("also when the app gives the canvas a size with a fraction", async () => {
    zoomPage();
    const { canvas } = setup({}, 777.4, 555.6);
    await frames();
    await frames();
    expect(canvas.width).toBeGreaterThan(0);
    expect(bitmapOf(canvas)).toEqual(await expectedBitmap(canvas));
  });

  it("follows the box when the app is resized", async () => {
    zoomPage();
    const { canvas, container } = setup({}, 777.4, 555.6);
    await frames();
    container.style.width = "640.3px";
    container.style.height = "480.9px";
    await frames();
    await frames();
    expect(bitmapOf(canvas)).toEqual(await expectedBitmap(canvas));
  });
});
// 時間を測るための一時的な行
