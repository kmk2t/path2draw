import { describe, expect, it } from "vitest";
import { BAD_RATIO_LIMIT, compare, newCanvas, readRaster } from "../../testing/pixels.ts";
import type { Raster } from "../../testing/render/diff.ts";
import { fixtures } from "../../testing/render/fixtures.ts";
import { tracePath } from "./trace-path.ts";

const SIZE = 120;

function raster(d: string, mode: "fill" | "stroke", evenodd: boolean, viaTrace: boolean): Raster {
  const { ctx } = newCanvas(SIZE, SIZE);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = "#c33";
  ctx.strokeStyle = "#136";
  ctx.lineWidth = 3;
  if (viaTrace) {
    ctx.beginPath();
    tracePath(ctx, d);
    if (mode === "fill") ctx.fill(evenodd ? "evenodd" : "nonzero");
    else ctx.stroke();
  } else {
    const p = new Path2D(d);
    if (mode === "fill") ctx.fill(p, evenodd ? "evenodd" : "nonzero");
    else ctx.stroke(p);
  }
  return readRaster(ctx, SIZE, SIZE);
}

async function expectSame(label: string, d: string): Promise<void> {
  for (const mode of ["fill", "stroke"] as const) {
    for (const evenodd of mode === "fill" ? [false, true] : [false]) {
      const { ratio, message } = await compare(
        `trace-path.${label.replace(/[^\w-]+/g, "_")}.${mode}${evenodd ? "-evenodd" : ""}`,
        raster(d, mode, evenodd, true),
        raster(d, mode, evenodd, false),
      );
      expect(ratio, `${label} ${mode}${evenodd ? "(evenodd)" : ""}: ${message}`).toBeLessThan(
        BAD_RATIO_LIMIT,
      );
    }
  }
}

const arcCases: Record<string, string> = {
  "small arc sweep=1": "M20 60 A40 30 0 0 1 100 60",
  "small arc sweep=0": "M20 60 A40 30 0 0 0 100 60",
  "large arc sweep=1": "M30 30 A40 40 0 1 1 90 90",
  "large arc sweep=0": "M30 30 A40 40 0 1 0 90 90",
  "rotated ellipse": "M20 90 A50 20 30 1 1 100 40 A50 20 30 0 0 20 90",
  "rotation -75 degrees": "M30 100 A60 15 -75 0 1 90 20",
  "radius too small": "M10 60 A5 5 0 0 1 110 60",
  "radius too small (ellipse)": "M10 60 A10 40 20 1 0 110 70",
  "radius 0": "M10 10 A0 30 0 0 1 100 100 L100 20 Z",
  "same start and end point": "M10 10 L60 10 A20 20 0 1 1 60 10 L60 60 Z",
  "full circle (two arcs)": "M90 60 A30 30 0 1 1 30 60 A30 30 0 1 1 90 60 Z",
  "from roundRect":
    "M20 20L85 20A20 20 0 0 1 105 40L105 60A30 30 0 0 1 75 90L15 90L15 25A5 5 0 0 1 20 20ZM15 20",
  "from arc":
    "M98.213 71.821A40 40 0 0 1 30.504 87.019A40 40 0 0 1 51.568 20.899L80 60A20 20 0 0 0 40 60A20 20 0 0 0 80 60",
};

describe("tracePath: same picture as new Path2D(d)", () => {
  for (const [name, scene] of Object.entries(fixtures)) {
    it(`fixture ${name}`, async () => {
      for (const shape of Object.values(scene.shapes)) {
        if (shape.type === "path") await expectSame(`${name}/${shape.id}`, shape.d);
      }
    });
  }
  for (const [name, d] of Object.entries(arcCases)) {
    it(`arc ${name}`, () => expectSame(name, d));
  }
});
