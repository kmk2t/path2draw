import { describe, expect, it } from "vitest";
import { fire, frames, key, setup } from "../../testing/app-main-mount.ts";
import { $, appCanvas, openPage, pixel } from "../../testing/page.ts";
import html from "./index.html?raw";

/** Draws a line across the middle of the canvas. */
async function lineAcross(canvas: HTMLCanvasElement) {
  fire(canvas, "pointerdown", [0.2, 0.5]);
  fire(canvas, "pointermove", [0.5, 0.5]);
  fire(canvas, "pointerup", [0.8, 0.5]);
  await frames();
}

/** Presses the canvas that many CSS pixels (as many units of a blank drawing) under the line. */
function pressBelow(canvas: HTMLCanvasElement, pixels: number) {
  const at: [number, number] = [0.5, 0.5 + pixels / canvas.getBoundingClientRect().height];
  fire(canvas, "pointerdown", at);
  fire(canvas, "pointermove", at);
  fire(canvas, "pointerup", at);
}

const isDarkAtMiddle = (canvas: HTMLCanvasElement) => {
  const [r, g] = pixel(canvas, 0.5, 0.5);
  return r < 100 && g < 100;
};

describe("the page app-own-tool", () => {
  it("has an eraser that reaches twice as far as the stock one", async () => {
    openPage(html);
    await import("./main.ts");
    const canvas = appCanvas();
    const stock = setup();
    await lineAcross(canvas);
    await lineAcross(stock.canvas);
    expect(isDarkAtMiddle(canvas)).toBe(true);
    key(canvas, { key: "e" });
    key(stock.canvas, { key: "e" });

    pressBelow(stock.canvas, 12);
    expect(stock.app.drawing.paths).toHaveLength(1);
    pressBelow(canvas, 12);
    await frames();
    expect(isDarkAtMiddle(canvas)).toBe(false);
    expect($("#app").querySelectorAll(".p2d-layer-row")).toHaveLength(0);
  });
});
