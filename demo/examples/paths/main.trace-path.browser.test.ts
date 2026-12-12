// Without Path2D (as in a canvas library for Node) the canvas draws the path data of a shape command by command.
// It has to be the same picture as with Path2D, arcs included.
import { draw } from "path2draw";
import { describe, expect, it, onTestFinished } from "vitest";
import { fixtures } from "../../testing/color-and-width-fixtures.ts";
import { BAD_RATIO_LIMIT, compare, readRaster } from "../../testing/pixels.ts";
import type { Raster } from "../../testing/render/diff.ts";

const SIZE = 120;

function withoutPath2D<T>(run: () => T): T {
  const real = globalThis.Path2D;
  (globalThis as { Path2D?: typeof Path2D }).Path2D = undefined;
  try {
    return run();
  } finally {
    globalThis.Path2D = real;
  }
}

/** The picture of the path data `d`, drawn with Path2D and without. */
function rasters(d: string, mode: "fill" | "stroke", evenodd: boolean): [Raster, Raster] {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `display:block;width:${SIZE}px;height:${SIZE}px`;
  document.body.append(canvas);
  // Drawn by the CPU, as the golden images are
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  const drawing = draw(canvas, { width: SIZE, height: SIZE, background: "#fff", maxPixelRatio: 1 });
  onTestFinished(() => {
    drawing.destroy();
    canvas.remove();
  });
  drawing.add(
    d,
    mode === "fill"
      ? { fillStyle: "#c33", fillRule: evenodd ? "evenodd" : "nonzero" }
      : { strokeStyle: "#136", lineWidth: 3 },
  );
  drawing.redraw(); // now, not in the next frame
  const withPath2D = readRaster(ctx, SIZE, SIZE);
  withoutPath2D(() => drawing.redraw());
  return [withPath2D, readRaster(ctx, SIZE, SIZE)];
}

async function expectSame(label: string, d: string): Promise<void> {
  for (const mode of ["fill", "stroke"] as const) {
    for (const evenodd of mode === "fill" ? [false, true] : [false]) {
      const [expected, traced] = rasters(d, mode, evenodd);
      const { ratio, message } = await compare(
        `trace-path.${label.replace(/[^\w-]+/g, "_")}.${mode}${evenodd ? "-evenodd" : ""}`,
        expected,
        traced,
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

describe("path data drawn without Path2D is the same picture as with it", () => {
  for (const [name, scene] of Object.entries(fixtures)) {
    it(`fixture ${name}`, async () => {
      for (const shape of Object.values(
        (scene as unknown as { shapes: Record<string, object> }).shapes,
      )) {
        const { type, id, d } = shape as { type: string; id: string; d?: string };
        if (type === "path" && d) await expectSame(`${name}/${id}`, d);
      }
    });
  }
  for (const [name, d] of Object.entries(arcCases)) {
    it(`arc ${name}`, () => expectSame(name, d));
  }
});
