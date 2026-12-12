import { draw, lineTool } from "path2draw";
import { describe, expect, it } from "vitest";
import { isBlueRgb, isWhiteRgb, pixelAt, shapesOf } from "../../testing/pen-pixels.ts";
import { BAD_RATIO_LIMIT, compare, readRaster, svgRaster } from "../../testing/pixels.ts";
import { drag, setupDrawing } from "../../testing/ui.ts";

const setup = (options: Parameters<typeof lineTool>[0] = {}) =>
  setupDrawing((canvas, size) =>
    draw(canvas, {
      ...size,
      tool: lineTool({ strokeStyle: "#1d4ed8", lineWidth: 12, ...options }),
    }),
  );

describe("lineTool in a browser", () => {
  it("a drag draws the line: the color and the width are on the pixels, and toSVG() puts it in the same place", async () => {
    const { canvas, drawing } = setup();
    drag(canvas, [
      [100, 100],
      [500, 300],
    ]);
    const [shape, ...others] = shapesOf(drawing);
    expect(others).toHaveLength(0);
    expect(shape).toMatchObject({
      type: "path",
      d: "M100 100L500 300",
      style: { strokeStyle: "#1d4ed8", lineWidth: 12, lineCap: "round", lineJoin: "round" },
    });
    const at = (x: number, y: number) => pixelAt(drawing, canvas, x, y);
    expect(isBlueRgb(at(300, 200))).toBe(true);
    expect(isBlueRgb(at(300, 200 + 9))).toBe(false);
    expect(isBlueRgb(at(300, 200 - 9))).toBe(false);
    expect(isWhiteRgb(at(300, 200 + 40))).toBe(true);
    // the round end reaches past the end point
    expect(isBlueRgb(at(96, 98))).toBe(true);
    expect(isWhiteRgb(at(86, 94))).toBe(true);

    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const { ratio, message } = await compare(
      "line-tool",
      await svgRaster(drawing.toSVG(), canvas.width, canvas.height),
      readRaster(ctx, canvas.width, canvas.height),
    );
    expect(ratio, message).toBeLessThan(BAD_RATIO_LIMIT);
  });

  it("lineCap decides the end: a butt end stops at the end point", () => {
    const { canvas, drawing } = setup({ lineCap: "butt" });
    drag(canvas, [
      [100, 300],
      [500, 300],
    ]);
    expect(isBlueRgb(pixelAt(drawing, canvas, 104, 300))).toBe(true);
    expect(isWhiteRgb(pixelAt(drawing, canvas, 94, 300))).toBe(true);
  });
});
