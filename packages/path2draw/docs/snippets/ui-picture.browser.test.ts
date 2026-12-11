import { describe, expect, it } from "vitest";
import { appCanvas, drawAcross, pixel } from "../../testing/docs-app.ts";
import { frames, page, red } from "../../testing/docs-page.ts";
import uiPictureHtml from "./ui-picture.html?raw";

describe("docs/ui.md", () => {
  it("ui-picture: the app is the shape of the picture, shows it, and draws red lines on it", async () => {
    const screenshot = document.createElement("canvas");
    screenshot.width = 640;
    screenshot.height = 400;
    const ctx = screenshot.getContext("2d") as CanvasRenderingContext2D;
    ctx.fillStyle = "#2f9e44";
    ctx.fillRect(0, 0, 640, 400);
    page(uiPictureHtml.replace("screenshot.png", screenshot.toDataURL()));
    await import("./ui-picture.ts");
    await frames();
    const canvas = appCanvas();
    const box = canvas.getBoundingClientRect();
    expect(box.width / box.height).toBeCloseTo(640 / 400, 1);
    expect(pixel(canvas, 0.5, 0.25)).toEqual([47, 158, 68, 255]);
    await drawAcross(canvas);
    expect(red(pixel(canvas, 0.5, 0.5))).toBe(true);
  });
});
