// A shape added with a function is drawn as the same picture as the same commands on a canvas or a Path2D.
import { draw } from "path2draw";
import { describe, expect, it, onTestFinished } from "vitest";
import { ARC_BAD_RATIO_LIMIT, compare, newCanvas, readRaster } from "../../testing/pixels.ts";

/** The part of the path commands shared by Path2D, CanvasRenderingContext2D and the object `add` gives to a function */
interface PathOps {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  closePath(): void;
  arc(x: number, y: number, r: number, s: number, e: number, ccw?: boolean): void;
  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    rot: number,
    s: number,
    e: number,
    ccw?: boolean,
  ): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void;
  roundRect(
    x: number,
    y: number,
    w: number,
    h: number,
    radii?: number | DOMPointInit | (number | DOMPointInit)[],
  ): void;
}

const PI = Math.PI;
const SIZE = 200;

const cases: Record<string, (p: PathOps) => void> = {
  "arc clockwise 90°": (p) => p.arc(100, 100, 60, 0, PI / 2),
  "arc counterclockwise 90°": (p) => p.arc(100, 100, 60, 0, PI / 2, true),
  "arc clockwise 270° (past π)": (p) => p.arc(100, 100, 60, 0, 1.5 * PI),
  "arc counterclockwise 270°": (p) => p.arc(100, 100, 60, 0, 1.5 * PI, true),
  "arc full circle": (p) => p.arc(100, 100, 60, 0, 2 * PI),
  "arc full circle (counterclockwise)": (p) => p.arc(100, 100, 60, 0, 2 * PI, true),
  "arc sweep beyond 2π": (p) => p.arc(100, 100, 60, 1, 1 + 5 * PI),
  "arc negative angle": (p) => p.arc(100, 100, 60, -PI / 3, -PI / 12),
  "arc end before start (clockwise, wraps into 0 to 2π)": (p) => p.arc(100, 100, 60, PI, PI / 2),
  "arc with a line to the start point (after moveTo)": (p) => {
    p.moveTo(10, 10);
    p.arc(100, 100, 60, 0, PI);
  },
  "arc two in a row": (p) => {
    p.arc(70, 100, 40, 0, PI);
    p.arc(130, 100, 40, PI, 2 * PI, true);
  },
  "arc radius 0": (p) => {
    p.moveTo(10, 10);
    p.arc(100, 100, 0, 0, PI);
  },
  ellipse: (p) => p.ellipse(100, 100, 80, 40, 0, 0, 1.6 * PI),
  "ellipse with rotation": (p) => p.ellipse(100, 100, 80, 35, PI / 6, 0.3, 4),
  "ellipse rotated, counterclockwise": (p) => p.ellipse(100, 100, 80, 35, -PI / 5, 0.3, 4, true),
  "ellipse full sweep with rotation": (p) => p.ellipse(100, 100, 85, 30, PI / 3, 0, 2 * PI),
  "ellipse tall, 180°": (p) => p.ellipse(100, 100, 30, 85, 0, PI / 2, 1.5 * PI),
  "arcTo right angle": (p) => {
    p.moveTo(20, 20);
    p.arcTo(180, 20, 180, 180, 40);
    p.lineTo(180, 190);
  },
  "arcTo acute angle": (p) => {
    p.moveTo(20, 150);
    p.arcTo(120, 30, 190, 160, 25);
    p.lineTo(190, 160);
  },
  "arcTo obtuse angle, turning left": (p) => {
    p.moveTo(20, 40);
    p.arcTo(100, 150, 190, 60, 50);
    p.lineTo(190, 60);
  },
  "arcTo fairly large arc (radius not too large)": (p) => {
    p.moveTo(30, 170);
    p.arcTo(30, 30, 170, 30, 90);
    p.lineTo(170, 30);
  },
  "arcTo collinear points give a line": (p) => {
    p.moveTo(20, 100);
    p.arcTo(100, 100, 180, 100, 30);
    p.lineTo(180, 100);
  },
  "arcTo radius 0 gives a line": (p) => {
    p.moveTo(20, 20);
    p.arcTo(180, 20, 180, 180, 0);
    p.lineTo(180, 180);
  },
  "roundRect single number": (p) => p.roundRect(30, 40, 140, 120, 25),
  "roundRect radius 0": (p) => p.roundRect(30, 40, 140, 120, 0),
  "roundRect four radii": (p) => p.roundRect(30, 40, 140, 120, [5, 20, 40, 60]),
  "roundRect two radii": (p) => p.roundRect(30, 40, 140, 120, [10, 50]),
  "roundRect three radii": (p) => p.roundRect(30, 40, 140, 120, [10, 40, 25]),
  "roundRect {x, y} corner": (p) => p.roundRect(30, 40, 140, 120, [{ x: 50, y: 15 }, 10]),
  "roundRect radius larger than the side is scaled down": (p) => p.roundRect(30, 40, 140, 100, 200),
  "roundRect negative width (mirrored)": (p) => p.roundRect(170, 40, -140, 120, [5, 20, 40, 60]),
  "roundRect negative height (mirrored)": (p) => p.roundRect(30, 160, 140, -120, [5, 20, 40, 60]),
  "roundRect then lineTo": (p) => {
    p.roundRect(30, 40, 100, 80, 20);
    p.lineTo(190, 190);
  },
};

const FILL = "rgba(30,120,220,0.45)";
const STROKE = "#c0392b";

function strokeAndFill(
  ctx: CanvasRenderingContext2D,
  run: (fillOrStroke: "fill" | "stroke") => void,
) {
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.fillStyle = FILL;
  ctx.strokeStyle = STROKE;
  run("fill");
  run("stroke");
}

function drawDirect(fn: (p: PathOps) => void) {
  const { ctx } = newCanvas(SIZE, SIZE);
  strokeAndFill(ctx, (op) => {
    ctx.beginPath();
    fn(ctx); // the real ctx.arc / ctx.ellipse / ctx.arcTo / ctx.roundRect
    ctx[op]();
  });
  return readRaster(ctx, SIZE, SIZE);
}

function drawViaRealPath2D(fn: (p: PathOps) => void) {
  const path = new Path2D();
  fn(path);
  const { ctx } = newCanvas(SIZE, SIZE);
  strokeAndFill(ctx, (op) => ctx[op](path));
  return readRaster(ctx, SIZE, SIZE);
}

function drawViaAdd(fn: (p: PathOps) => void) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `display:block;width:${SIZE}px;height:${SIZE}px`;
  document.body.append(canvas);
  // Drawn by the CPU, as the canvases above
  canvas.getContext("2d", { willReadFrequently: true });
  const drawing = draw(canvas, { width: SIZE, height: SIZE, background: "#fff", maxPixelRatio: 1 });
  onTestFinished(() => {
    drawing.destroy();
    canvas.remove();
  });
  drawing.add((path) => fn(path as unknown as PathOps), {
    fillStyle: FILL,
    strokeStyle: STROKE,
    lineWidth: 3,
    lineJoin: "round",
  });
  drawing.redraw(); // now, not in the next frame
  return readRaster(canvas.getContext("2d") as CanvasRenderingContext2D, SIZE, SIZE);
}

describe("a function given to add draws the same picture as the real ctx and Path2D", () => {
  for (const [name, fn] of Object.entries(cases)) {
    it(name, async () => {
      const mine = drawViaAdd(fn);
      const r = await compare(
        `path-data.${name}.vs-ctx`,
        drawDirect(fn),
        mine,
        ARC_BAD_RATIO_LIMIT,
      );
      expect(r.ratio, r.message).toBeLessThan(ARC_BAD_RATIO_LIMIT);
      // also matches the real Path2D given the same commands
      const r2 = await compare(
        `path-data.${name}.vs-path2d`,
        drawViaRealPath2D(fn),
        mine,
        ARC_BAD_RATIO_LIMIT,
      );
      expect(r2.ratio, r2.message).toBeLessThan(ARC_BAD_RATIO_LIMIT);
    });
  }

  it("the comparison itself works (a different arc exceeds the threshold)", async () => {
    const a = drawDirect((p) => p.arc(100, 100, 60, 0, PI / 2));
    const b = drawViaAdd((p) => p.arc(100, 100, 60, 0, PI / 2, true));
    const r = await compare("sanity", a, b, ARC_BAD_RATIO_LIMIT);
    expect(r.ratio).toBeGreaterThanOrEqual(ARC_BAD_RATIO_LIMIT);
  });
});
