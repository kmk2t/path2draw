import { afterEach, describe, expect, it } from "vitest";
import {
  fakeStore,
  type Patch,
  type Scene,
  type Shape,
  Z_FORMAT,
} from "../../testing/fake-store.ts";
import { readD } from "../../testing/path-d.ts";
import { BAD_RATIO_LIMIT, compare, newCanvas, readRaster } from "../../testing/pixels.ts";
import { CHANNEL_THRESHOLD } from "../../testing/render/diff.ts";
import { bestOfRounds, MOVE_LIMITS } from "../../testing/speed.ts";
import { type Drag, type Hit, type Sample, sample, toolOn } from "../../testing/tool.ts";
import { canvasHit, type ToolBoard, toolBoard, type Who } from "../../testing/tool-board.ts";
// colocation-ignore: the pixels of what the eraser leaves are only seen where draw paints the scene, and only draw saves and loads it
import { type Drawing, type DrawingData, draw } from "./attach.ts";
import { partEraserTool } from "./part-eraser.ts";

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const f of cleanup.splice(0).reverse()) f();
});

const LEFT = 20;
const TOP = 30;
const WIDTH = 800;
const HEIGHT = 600;
const RADIUS = 10;
const LINE_WIDTH = 6;
const THICK_LINE_WIDTH = 12;
const BLACK = "#111111";
const RED = "#e00000";
const BLUE = "#0000e0";

type StrokeInit = { points: number[]; pressures?: number[] };
type PathInit = { d: string };

function shape(
  id: string,
  z: string,
  geometry: StrokeInit | PathInit,
  style: Shape["style"] = {},
  transform?: Shape["transform"],
): Shape {
  const base = {
    id,
    z,
    style: {
      strokeStyle: BLACK,
      lineWidth: LINE_WIDTH,
      lineCap: "round" as const,
      lineJoin: "round" as const,
      ...style,
    },
    ...(transform ? { transform } : {}),
  };
  return "d" in geometry
    ? { ...base, type: "path", ...geometry }
    : { ...base, type: "stroke", ...geometry };
}

const stroke = (id: string, z: string, points: number[], style?: Shape["style"]): Shape =>
  shape(id, z, { points }, style);
const path = (id: string, z: string, d: string, style?: Shape["style"]): Shape =>
  shape(id, z, { d }, style);

type Xy = [number, number];

const board = (shapes: Shape[], radius: number | ((event: PointerEvent) => number) = RADIUS) =>
  toolBoard(partEraserTool({ radius }), { shapes, unitsPerPixel: 1 });
const start = (...shapes: Shape[]) => board(shapes);

function drag(b: ToolBoard, ...points: Xy[]): void {
  const [first, ...rest] = points as [Xy, ...Xy[]];
  b.down(first);
  for (const p of rest) b.move(p);
  b.up(rest.at(-1) ?? first);
}

const byZ = (a: Shape, b: Shape): number =>
  a.z !== b.z ? (a.z < b.z ? -1 : 1) : a.id === b.id ? 0 : a.id < b.id ? -1 : 1;
const sorted = (scene: Scene): Shape[] => Object.values(scene.shapes).sort(byZ);
const saved = (b: ToolBoard): Shape[] => sorted(b.store.getScene());

const pointsOf = (s: Shape | undefined): number[] => (s?.type === "stroke" ? s.points : []);
const dOf = (s: Shape | undefined): string => (s?.type === "path" ? s.d : "");

function painted(scene: Scene): { canvas: HTMLCanvasElement; drawing: Drawing; image: ImageData } {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:${LEFT}px;top:${TOP}px;width:${WIDTH}px;aspect-ratio:${WIDTH}/${HEIGHT}`;
  document.body.append(canvas);
  const data = { ...scene, background: "#ffffff" } as unknown as DrawingData;
  const drawing = draw(canvas, { data, maxPixelRatio: 1, tool: null });
  cleanup.push(() => {
    drawing.destroy();
    canvas.remove();
  });
  drawing.redraw();
  return { canvas, drawing, image: pixels(canvas) };
}

function pixels(canvas: HTMLCanvasElement): ImageData {
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  expect([canvas.width, canvas.height]).toEqual([WIDTH, HEIGHT]);
  return ctx.getImageData(0, 0, WIDTH, HEIGHT);
}

const shown = (b: ToolBoard): ImageData => painted(b.shown()).image;

function colorAt(image: ImageData, x: number, y: number): [number, number, number] {
  const i = (Math.round(y) * image.width + Math.round(x)) * 4;
  return [image.data[i] as number, image.data[i + 1] as number, image.data[i + 2] as number];
}

const isWhite = ([r, g, b]: [number, number, number]): boolean => r > 240 && g > 240 && b > 240;
const isBlack = ([r, g, b]: [number, number, number]): boolean => r < 60 && g < 60 && b < 60;
const isRed = ([r, g, b]: [number, number, number]): boolean => r > 180 && g < 60 && b < 60;
const isBlue = ([r, g, b]: [number, number, number]): boolean => r < 60 && g < 60 && b > 180;

const DIFFERENCE_WHERE_AN_EDGE_MOVED_HALF_A_PIXEL = 128;
// Chromium and Firefox draw a long curve and the same curve in pieces one unit long a fraction of
// a pixel apart (WebKit draws both the same: no pixel differs). Up to this share of the inked
// pixels may differ by more than CHANNEL_THRESHOLD; a line that moved differs on its whole edge
const SHARE_OF_INK_THAT_BROWSERS_DRAW_DIFFERENTLY = 0.15;

// The pixels where a test looks, worked out once for each `where` (a test compares the same pixels several times)
const masks = new WeakMap<(x: number, y: number) => boolean, Uint8Array>();
function maskOf(where: (x: number, y: number) => boolean, width: number, height: number) {
  let mask = masks.get(where);
  if (mask?.length !== width * height) {
    mask = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) mask[y * width + x] = where(x, y) ? 1 : 0;
    }
    masks.set(where, mask);
  }
  return mask;
}

function changed(
  a: ImageData,
  b: ImageData,
  where: (x: number, y: number) => boolean,
  threshold = CHANNEL_THRESHOLD,
): number {
  const mask = maskOf(where, a.width, a.height);
  let n = 0;
  for (let p = 0; p < mask.length; p++) {
    if (!mask[p]) continue;
    const i = p * 4;
    const r = Math.abs((a.data[i] as number) - (b.data[i] as number));
    const g = Math.abs((a.data[i + 1] as number) - (b.data[i + 1] as number));
    const bl = Math.abs((a.data[i + 2] as number) - (b.data[i + 2] as number));
    if (Math.max(r, g, bl) > threshold) n++;
  }
  return n;
}

// Math.hypot only near the edge of the distance: the squares decide the rest the same way
const awayFrom =
  (distance: number, ...points: [number, number][]) =>
  (x: number, y: number): boolean =>
    points.every(([px, py]) => {
      const squared = (x - px) ** 2 + (y - py) ** 2;
      if (squared > (distance + 1) ** 2) return true;
      if (squared < (distance - 1) ** 2) return false;
      return Math.hypot(x - px, y - py) > distance;
    });

async function svgRaster(drawing: Drawing) {
  const url = URL.createObjectURL(new Blob([drawing.toSVG()], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const { ctx } = newCanvas(WIDTH, HEIGHT);
    ctx.drawImage(img, 0, 0, WIDTH, HEIGHT);
    return readRaster(ctx, WIDTH, HEIGHT);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function expectSameAsSvg(name: string, b: ToolBoard) {
  const { drawing, canvas } = painted(b.store.getScene());
  const onCanvas = readRaster(canvas.getContext("2d") as CanvasRenderingContext2D, WIDTH, HEIGHT);
  const { ratio, message } = await compare(name, await svgRaster(drawing), onCanvas);
  expect(ratio, message).toBeLessThan(BAD_RATIO_LIMIT);
}

function wave(y: number, step: number, from = 100, to = 700): number[] {
  const points: number[] = [];
  for (let x = from; x <= to; x += step) points.push(x, y + 60 * Math.sin((x - from) / 60));
  return points;
}

const BENDS = [100, 300, 200, 260, 300, 300, 400, 260, 500, 300, 600, 260, 700, 300];
const LINE_Y = 300;
const LINE = [100, LINE_Y, 700, LINE_Y];
const REACH = RADIUS + LINE_WIDTH / 2;
const THICK_REACH = RADIUS + THICK_LINE_WIDTH / 2;

// What penTool wrote for a line the pen drew at pressure 0.8, 10 wide, from (100, 100) to (700, 100)
const PEN_LINE = path(
  "pen",
  "V",
  `M100 100c22.22 -3.39 26.15 2.25 40 20${"c6.67 -6.67 13.33 -13.33 20 -20c6.67 6.67 13.33 13.33 20 20".repeat(14)}`,
  { lineWidth: 13.6 },
);

describe("eraserTool with part on a freehand stroke", () => {
  it("does not cut a hidden or locked stroke, and writes nothing", () => {
    const b = start(
      { ...stroke("hidden", "a", LINE), hidden: true },
      { ...stroke("locked", "b", LINE), locked: true },
    );
    const before = saved(b);
    drag(b, [400, LINE_Y - 30], [400, LINE_Y + 30]);
    expect(saved(b)).toEqual(before);
    expect(b.store.steps).toEqual([]);
  });

  it("erased in the middle, it becomes two strokes, and only the erased place loses its pixels", async () => {
    const b = start(stroke("a", "a", LINE));
    const before = shown(b);
    drag(b, [400, LINE_Y - 30], [400, LINE_Y + 30]);

    const [left, right] = saved(b);
    expect(saved(b)).toHaveLength(2);
    expect(left?.type).toBe("stroke");
    expect(right?.type).toBe("stroke");
    expect(pointsOf(left)).toEqual([100, LINE_Y, 400 - REACH, LINE_Y]);
    expect(pointsOf(right)).toEqual([400 + REACH, LINE_Y, 700, LINE_Y]);
    expect(left?.style).toEqual(right?.style);

    const after = shown(b);
    expect(isWhite(colorAt(after, 400, LINE_Y))).toBe(true);
    expect(isWhite(colorAt(after, 400 - RADIUS + 1, LINE_Y))).toBe(true);
    expect(isBlack(colorAt(after, 400 - REACH - 4, LINE_Y))).toBe(true);
    expect(isBlack(colorAt(after, 400 + REACH + 4, LINE_Y))).toBe(true);
    const far = awayFrom(REACH + 5, [400, LINE_Y]);
    expect(changed(before, after, far)).toBe(0);
    await expectSameAsSvg("part-eraser.middle", b);
  });

  it("erased at an end, it is one shorter stroke, with the same id", () => {
    const b = start(stroke("a", "a", LINE));
    drag(b, [690, LINE_Y - 30], [690, LINE_Y + 30], [720, LINE_Y]);
    const shapes = saved(b);
    expect(shapes).toHaveLength(1);
    expect(shapes[0]?.id).toBe("a");
    expect(pointsOf(shapes[0])).toEqual([100, LINE_Y, 690 - REACH, LINE_Y]);
  });

  it("erased from end to end, it is gone", () => {
    const b = start(stroke("a", "a", LINE));
    drag(b, [90, LINE_Y], [710, LINE_Y]);
    expect(saved(b)).toHaveLength(0);
    expect(isWhite(colorAt(shown(b), 400, LINE_Y))).toBe(true);
  });

  it("a press without a move erases what is under the pointer", () => {
    const b = start(stroke("a", "a", LINE));
    drag(b, [400, LINE_Y]);
    expect(saved(b).map(pointsOf)).toEqual([
      [100, LINE_Y, 400 - REACH, LINE_Y],
      [400 + REACH, LINE_Y, 700, LINE_Y],
    ]);
  });

  it.each([
    ["a stroke with a point every 4 units", wave(300, 4)],
    ["a stroke of a few points far apart, drawn as curves", BENDS],
  ])("what is left of %s is drawn where it was", async (_name, points) => {
    const b = start(stroke("a", "a", points));
    const before = shown(b);
    const cuts: [number, number][] = [
      [250, 280],
      [450, 280],
    ];
    for (const [x, y] of cuts) drag(b, [x, y - 60], [x, y + 60]);
    expect(saved(b)).toHaveLength(3);

    const after = shown(b);
    const column = (x: number): [number, number][] =>
      Array.from({ length: 13 }, (_, i): [number, number] => [x, 220 + i * 10]);
    const far = awayFrom(REACH + 5, ...column(250), ...column(450));
    expect(changed(before, after, far, DIFFERENCE_WHERE_AN_EDGE_MOVED_HALF_A_PIXEL)).toBe(0);
    let inked = 0;
    for (let i = 0; i < before.data.length; i += 4) if ((before.data[i] as number) < 128) inked++;
    console.log(
      `part eraser, ${_name}: ${changed(before, after, far)} of ${inked} inked pixels differ away from the eraser`,
    );
    expect(inked).toBeGreaterThan(3000);
    expect(changed(before, after, far)).toBeLessThan(
      inked * SHARE_OF_INK_THAT_BROWSERS_DRAW_DIFFERENTLY,
    );
    const near = (x: number): boolean => Math.abs(x - 250) < RADIUS - 2;
    expect(changed(before, after, near)).toBeGreaterThan(0);
    let ink = 0;
    for (let y = 0; y < HEIGHT; y++) if (!isWhite(colorAt(after, 250, y))) ink++;
    expect(ink).toBe(0);
    await expectSameAsSvg("part-eraser.left", b);
  });

  it("a dot (a tap of the pen) is erased whole", () => {
    const b = start(stroke("a", "a", [300, 200, 300, 200]));
    drag(b, [305, 205]);
    expect(saved(b)).toHaveLength(0);
  });

  it("a line the pen drew (relative curves) splits in two in the middle, and the parts keep its width", () => {
    const b = start(PEN_LINE);
    drag(b, [400, 60], [400, 140]);
    const parts = saved(b);
    expect(parts).toHaveLength(2);
    for (const part of parts) {
      expect(part.type).toBe("path");
      expect(part.style).toEqual(PEN_LINE.style);
    }
    expect(parts[0]?.id).toBe(PEN_LINE.id);
  });

  it("is split in two by rubbing out its middle with eraserTool({ part: true })", () => {
    // What penTool wrote for a wave drawn with a mouse, 10 wide
    const penWave = path(
      "wave",
      "V",
      "M100 300c6.67 24.25 13.33 48.49 20 72.74c40.53 -26.55 64.18 -70.13 94.63 -106.58c15.18 -18.18 34.99 -41.73 60 -45.55c26.88 -4.1 48.35 14.75 65.37 33.13c28.82 31.13 49.92 68.8 80 98.82c13.4 13.37 30.08 27.06 50 27.62c22.27 0.62 40.84 -15.53 55.38 -30.49c33.22 -34.17 68.33 -101.78 109.25 -122.91c20.2 -10.43 31.17 -6.23 51.44 -0.41c3.65 1.05 7.91 1.45 10.65 4.62c4.55 5.26 4.33 12.91 4.57 19.25c0.61 16.54 -0.76 33.22 -1.29 49.76",
      { lineWidth: 10 },
    );
    const b = start(penWave);
    drag(b, [400, 200], [400, 300], [400, 400]);
    const parts = saved(b);
    expect(parts).toHaveLength(2);
    for (const part of parts) expect(part.type).toBe("path");
  });
});

describe("eraserTool with part on an outline of straight lines", () => {
  it("a polyline becomes open polylines, one shape for each part", () => {
    const b = start(path("a", "a", "M100 100L300 100L300 300"));
    drag(b, [200, 70], [200, 130]);
    expect(saved(b).map(dOf)).toEqual([
      `M100 100L${200 - REACH} 100`,
      `M${200 + REACH} 100L300 100L300 300`,
    ]);
    expect(saved(b)[0]?.id).toBe("a");
  });

  it("eraserTool with part cuts the line in two", () => {
    // A line of polylineTool, 8 wide
    const b = start(path("a", "a", "M100 100L400 100L400 400", { lineWidth: 8 }));
    drag(b, [250, 70], [250, 130]);
    const parts = saved(b).map(dOf);
    expect(parts).toHaveLength(2);
    for (const d of parts) expect(d).toMatch(/^M[\d. ]+(L[\d. ]+)+$/);
  });

  it("a rectangle becomes one open polyline that starts and ends at the cut", () => {
    // What shapeTool writes for a drag from (100, 100) to (300, 250)
    const rect: Shape = {
      id: "rect",
      type: "path",
      z: "V",
      d: "M100 100L300 100L300 250L100 250Z",
      style: { strokeStyle: BLACK, lineWidth: 6, lineJoin: "round" },
    };
    const b = start(rect);
    drag(b, [270, 175], [330, 175]);
    const shapes = saved(b);
    expect(shapes).toHaveLength(1);
    expect(shapes[0]?.id).toBe(rect.id);
    expect(shapes[0]?.style).toEqual(rect.style);
    expect(dOf(shapes[0])).toBe(
      `M300 ${175 + REACH}L300 250L100 250L100 100L300 100L300 ${175 - REACH}`,
    );
    const picture = shown(b);
    expect(isWhite(colorAt(picture, 300, 175))).toBe(true);
    const firstCorner = [100, 100] as const;
    const outerEdgeOfTheJoinAtTheFirstCorner = [100 - 2, 100 - 2] as const;
    expect(isBlack(colorAt(picture, ...firstCorner))).toBe(true);
    expect(isBlack(colorAt(picture, ...outerEdgeOfTheJoinAtTheFirstCorner))).toBe(true);
  });

  it("a rectangle cut in two places becomes two polylines", async () => {
    const b = start(path("a", "a", "M100 100L300 100L300 250L100 250Z"));
    drag(b, [200, 60], [200, 290]);
    expect(saved(b).map(dOf)).toEqual([
      `M${200 + REACH} 100L300 100L300 250L${200 + REACH} 250`,
      `M${200 - REACH} 250L100 250L100 100L${200 - REACH} 100`,
    ]);
    await expectSameAsSvg("part-eraser.rect", b);
  });

  it("the part of a closed outline that is not touched stays closed", () => {
    const d = "M100 100L200 100L200 200L100 200ZM400 100L500 100L500 200Z";
    const b = start(path("a", "a", d));
    drag(b, [150, 70], [150, 130]);
    expect(saved(b).map(dOf)).toEqual([
      `M${150 + REACH} 100L200 100L200 200L100 200L100 100L${150 - REACH} 100`,
      "M400 100L500 100L500 200Z",
    ]);
  });

  it("the end of a line with flat ends is erased as soon as the eraser reaches it", () => {
    const b = start(path("a", "a", "M100 300L700 300", { lineCap: "butt" }));
    const eraserPastTheEndOfTheLine = 700 + RADIUS;
    drag(b, [eraserPastTheEndOfTheLine, LINE_Y]);
    expect(saved(b).map(dOf)).toEqual([`M100 300L${eraserPastTheEndOfTheLine - REACH} 300`]);
  });
});

function cubicPointAt(cubic: readonly number[], t: number): Xy {
  const u = 1 - t;
  const [a, b, d, e] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  const n = (i: number) => cubic[i] as number;
  return [a * n(0) + b * n(2) + d * n(4) + e * n(6), a * n(1) + b * n(3) + d * n(5) + e * n(7)];
}

function sampledLines(d: string, perCurve: number): Xy[][] {
  const lines: Xy[][] = [];
  let at: Xy = [0, 0];
  for (const [letter, ...n] of readD(d)) {
    if (letter === "M") {
      at = [n[0] as number, n[1] as number];
      lines.push([at]);
    } else if (letter === "L") {
      at = [n[0] as number, n[1] as number];
      lines.at(-1)?.push(at);
    } else if (letter === "C") {
      const curve = [...at, ...n];
      for (let i = 1; i <= perCurve; i++) lines.at(-1)?.push(cubicPointAt(curve, i / perCurve));
      at = [n[4] as number, n[5] as number];
    }
  }
  return lines;
}

function distanceToSegment([x, y]: Xy, [ax, ay]: Xy, [bx, by]: Xy): number {
  const dx = bx - ax;
  const dy = by - ay;
  const t =
    dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
}

function distanceToLines(p: Xy, lines: Xy[][]): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (const line of lines)
    for (let i = 0; i + 1 < line.length; i++)
      nearest = Math.min(nearest, distanceToSegment(p, line[i] as Xy, line[i + 1] as Xy));
  return nearest;
}

describe("eraserTool with part on a curve", () => {
  const BEND = "M100 300C200 100 400 500 500 300";
  const CROSSING: [number, number][] = [
    [300, 220],
    [300, 380],
  ];
  const DRAG_CLEARANCE = REACH - 0.5;

  function expectTheRestIsTheSameCurve(d: string, shapes: Shape[]): void {
    const original = sampledLines(d, 4000);
    const eraser: Xy[][] = [CROSSING as Xy[]];
    let parts = 0;
    for (const s of shapes) {
      for (const line of sampledLines(dOf(s), 64)) {
        parts++;
        for (const p of line) {
          expect(distanceToLines(p, original)).toBeLessThanOrEqual(0.01);
          expect(distanceToLines(p, eraser)).toBeGreaterThanOrEqual(DRAG_CLEARANCE);
        }
      }
    }
    expect(parts).toBe(shapes.length);
  }

  it("a line of C, erased in the middle, becomes two shapes of the same curve, and nothing is left inside the circle", () => {
    const b = start(path("a", "a", BEND));
    drag(b, ...CROSSING);
    const shapes = saved(b);
    expect(shapes).toHaveLength(2);
    expect(shapes[0]?.id).toBe("a");
    for (const s of shapes) {
      expect(dOf(s)).toMatch(/^M[\d.]+ [\d.]+c[-\d. ]+$/);
      expect(s.style).toEqual(shapes[0]?.style);
    }
    expectTheRestIsTheSameCurve(BEND, shapes);
  });

  it("a line written with a relative c is cut the same way", () => {
    const relative = "M100 300c100 -200 300 200 400 0";
    const b = start(path("a", "a", relative));
    drag(b, ...CROSSING);
    const shapes = saved(b);
    expect(shapes).toHaveLength(2);
    expectTheRestIsTheSameCurve(relative, shapes);
  });

  it("a line of Q is cut, and what is left is written with c", () => {
    const quadratic = "M100 300Q300 100 500 300";
    const b = start(path("a", "a", quadratic));
    drag(b, [300, 150], [300, 250]);
    const shapes = saved(b);
    expect(shapes).toHaveLength(2);
    for (const s of shapes) expect(dOf(s)).toMatch(/c/);
    const before = sampledLines("M100 300C233.33 166.67 366.67 166.67 500 300", 4000);
    for (const s of shapes)
      for (const line of sampledLines(dOf(s), 64))
        for (const p of line) expect(distanceToLines(p, before)).toBeLessThanOrEqual(0.02);
    expect(dOf(shapes[0])).not.toContain("Q");
  });

  it("a curve that the eraser crosses twice becomes three shapes, and the ones at the ends keep their ends", () => {
    const b = start(path("a", "a", "M100 300C200 100 400 500 500 300"));
    drag(b, [200, 100], [200, 400], [400, 400], [400, 100]);
    const shapes = saved(b);
    expect(shapes.length).toBeGreaterThanOrEqual(3);
    expect(dOf(shapes[0])).toMatch(/^M100 300c/);
  });

  it("a closed outline with curves becomes one open line that starts and ends at the cut", () => {
    const closed = "M100 300C100 150 300 150 300 300C300 450 100 450 100 300Z";
    const b = start(path("a", "a", closed));
    drag(b, [200, 100], [200, 190]);
    const shapes = saved(b);
    expect(shapes).toHaveLength(1);
    expect(shapes[0]?.id).toBe("a");
    expect(dOf(shapes[0])).not.toMatch(/z$/i);
    const openLine = sampledLines(dOf(shapes[0]), 2)[0] as Xy[];
    const [first, last] = [openLine[0] as Xy, openLine.at(-1) as Xy];
    for (const p of [first, last])
      expect(Math.hypot(p[0] - 200, p[1] - 190)).toBeGreaterThan(REACH - 1);
  });

  it("a part that is only straight lines is written as lines, and a part with a curve as c", () => {
    const b = start(path("a", "a", "M100 300L200 300C250 100 350 100 400 300"));
    drag(b, [150, 270], [150, 330]);
    const [left, right] = saved(b);
    expect(dOf(left)).toBe(`M100 300L${150 - REACH} 300`);
    expect(dOf(right)).toMatch(new RegExp(`^M${150 + REACH} 300l[-\\d.]+ 0c`));
  });

  it("a stroke is cut as before", () => {
    const b = start(stroke("a", "a", LINE));
    drag(b, [400, LINE_Y - 30], [400, LINE_Y + 30]);
    expect(saved(b).map(pointsOf)).toEqual([
      [100, LINE_Y, 400 - REACH, LINE_Y],
      [400 + REACH, LINE_Y, 700, LINE_Y],
    ]);
  });

  it("one drag over a curve is one undo step", () => {
    const b = start(path("a", "a", BEND));
    const before = saved(b);
    drag(b, [200, 100], [200, 400], [400, 400], [400, 100]);
    expect(saved(b).length).toBeGreaterThan(1);
    expect(b.store.steps).toHaveLength(1);
    b.store.undo();
    expect(saved(b)).toEqual(before);
  });

  it("a curve that was added with add is cut and its parts are drawn", () => {
    const b = start(path("a", "a", BEND, { strokeStyle: BLACK, lineWidth: LINE_WIDTH }));
    drag(b, ...CROSSING);
    expect(saved(b)).toHaveLength(2);
    const picture = shown(b);
    expect(isWhite(colorAt(picture, 300, 300))).toBe(true);
    const curve = [100, 300, 200, 100, 400, 500, 500, 300];
    for (const t of [0.05, 0.95]) {
      const [x, y] = cubicPointAt(curve, t);
      expect(isBlack(colorAt(picture, x, y))).toBe(true);
    }
  });
});

describe("eraserTool with part keeps the order of the shapes", () => {
  const lineWidth = THICK_LINE_WIDTH;
  const below = path("below", "a", "M200 200L200 400", { strokeStyle: BLUE, lineWidth });
  const cut = stroke("cut", "b", [100, LINE_Y, 700, LINE_Y], { lineWidth });
  const above = path("above", "c", "M600 200L600 400", { strokeStyle: RED, lineWidth });

  function expectOrder(image: ImageData): void {
    expect(isBlack(colorAt(image, 200, LINE_Y))).toBe(true);
    expect(isRed(colorAt(image, 600, LINE_Y))).toBe(true);
    expect(isBlue(colorAt(image, 200, 250))).toBe(true);
    expect(isBlack(colorAt(image, 500, LINE_Y))).toBe(true);
  }

  it("the parts of a cut line stay under the shape above it and over the shape below it", () => {
    const b = start(below, cut, above);
    expectOrder(shown(b));
    drag(b, [300, 260], [300, 340]);
    drag(b, [400, 260], [400, 340]);

    const shapes = saved(b);
    expect(shapes.map((s) => s.id).filter((id) => id.length < 10)).toEqual([
      "below",
      "cut",
      "above",
    ]);
    expect(shapes).toHaveLength(5);
    expect(shapes[0]?.id).toBe("below");
    expect(shapes[4]?.id).toBe("above");
    const startsOfThePartsFromLeftToRight = shapes.slice(1, 4).map((s) => pointsOf(s)[0]);
    expect(startsOfThePartsFromLeftToRight).toEqual([100, 300 + THICK_REACH, 400 + THICK_REACH]);
    const after = painted(b.store.getScene());
    expectOrder(after.image);
    expect(isWhite(colorAt(after.image, 300, LINE_Y))).toBe(true);

    const again = painted(JSON.parse(JSON.stringify(after.drawing)));
    expect(sorted(JSON.parse(JSON.stringify(again.drawing)))).toEqual(shapes);
    expectOrder(again.image);
  });

  it("a part of a part is still between the same two shapes", () => {
    const b = start(below, cut, above);
    drag(b, [300, 260], [300, 340]);
    drag(b, [150, 260], [150, 340]);
    drag(b, [450, 260], [450, 340]);
    const shapes = saved(b);
    expect(shapes).toHaveLength(6);
    expect([shapes[0]?.id, shapes[5]?.id]).toEqual(["below", "above"]);
    expect(new Set(shapes.map((s) => s.z)).size).toBe(6);
    expectOrder(shown(b));
  });
});

const HIT_TEST_OF_A_CURVE_IS_OFF_BY_UP_TO = 0.5;

function expectOnTheOutline(d: string, shapes: Shape[], eraser: Xy[]): void {
  const ctx = newCanvas(1, 1).ctx;
  const outline = new Path2D(d);
  ctx.lineWidth = HIT_TEST_OF_A_CURVE_IS_OFF_BY_UP_TO * 2;
  for (const s of shapes) {
    for (const line of sampledLines(dOf(s), 64)) {
      for (const p of line) {
        expect(ctx.isPointInStroke(outline, ...p), `${p} of ${dOf(s)}`).toBe(true);
        expect(distanceToLines(p, [eraser])).toBeGreaterThanOrEqual(REACH - 0.5);
      }
    }
  }
}

describe("eraserTool with part on an arc", () => {
  const [CX, CY, RX, RY] = [350, 300, 150, 100];
  const ELLIPSE = `M${CX + RX} ${CY}A${RX} ${RY} 0 0 1 ${CX - RX} ${CY}A${RX} ${RY} 0 0 1 ${CX + RX} ${CY}Z`;
  const TOP: Xy[] = [
    [CX, CY - RY - 30],
    [CX, CY - RY + 30],
  ];

  it("an ellipse erased at the top is one open line of the same ellipse, and only the top is gone", () => {
    const b = start(path("a", "a", ELLIPSE));
    drag(b, ...TOP);
    const shapes = saved(b);
    expect(shapes).toHaveLength(1);
    expect(shapes[0]?.id).toBe("a");
    expect(dOf(shapes[0])).toMatch(/^M[\d.]+ [\d.]+c[-\d. c]+$/);
    expectOnTheOutline(ELLIPSE, shapes, TOP);
    const openLine = sampledLines(dOf(shapes[0]), 2)[0] as Xy[];
    for (const [x, y] of [openLine[0] as Xy, openLine.at(-1) as Xy])
      expect(Math.hypot(x - CX, y - (CY - RY))).toBeLessThan(REACH + 1);
    const picture = shown(b);
    expect(isWhite(colorAt(picture, CX, CY - RY))).toBe(true);
    expect(isBlack(colorAt(picture, CX, CY + RY))).toBe(true);
    expect(isBlack(colorAt(picture, CX - RX, CY))).toBe(true);
    expect(isBlack(colorAt(picture, CX + RX, CY))).toBe(true);
  });

  it("an arc erased in the middle becomes two shapes on the same arc", () => {
    const arc = "M200 500A100 100 0 0 1 400 500";
    const b = start(path("a", "a", arc));
    const cut: Xy[] = [
      [300, 370],
      [300, 430],
    ];
    drag(b, ...cut);
    const shapes = saved(b);
    expect(shapes).toHaveLength(2);
    expect(shapes[0]?.id).toBe("a");
    expect(dOf(shapes[0])).toMatch(/^M200 500c/);
    expectOnTheOutline(arc, shapes, cut);
  });

  it("a turned arc, a large arc and an arc after a curve are cut on the same outline", () => {
    const turned = "M100 150A150 60 30 1 0 300 150";
    const curveThenArc = "M400 500C450 450 500 450 550 500A30 30 0 0 1 600 500";
    const b = start(path("t", "a", turned), path("m", "b", curveThenArc));
    const acrossTheTurnedArc: Xy[] = [
      [200, 60],
      [200, 260],
    ];
    const acrossTheArcAfterTheCurve: Xy[] = [
      [575, 440],
      [575, 520],
    ];
    drag(b, ...acrossTheTurnedArc);
    drag(b, ...acrossTheArcAfterTheCurve);
    const shapes = saved(b);
    const m = shapes.findIndex((s) => s.id === "m");
    const [ofTheTurnedArc, ofTheOther] = [shapes.slice(0, m), shapes.slice(m)];
    expect(ofTheTurnedArc.length).toBeGreaterThan(1);
    expectOnTheOutline(turned, ofTheTurnedArc, acrossTheTurnedArc);
    expect(ofTheOther).toHaveLength(2);
    expectOnTheOutline(curveThenArc, ofTheOther, acrossTheArcAfterTheCurve);
    expect(shapes.map(dOf).join()).not.toMatch(/a/i);
  });

  it("an arc of no radius is a straight line, and is cut as one", () => {
    const b = start(path("a", "a", "M100 100A0 0 0 0 1 300 100"));
    drag(b, [200, 70], [200, 130]);
    expect(saved(b).map(dOf)).toEqual([
      `M100 100L${200 - REACH} 100`,
      `M${200 + REACH} 100L300 100`,
    ]);
  });

  it("a rounded rectangle of shapeTool keeps its round corners, and an ellipse of shapeTool is cut too", () => {
    // What shapeTool writes for a drag from (100, 100) to (300, 250), and one from (400, 100) to (700, 300)
    const style = { strokeStyle: BLACK, lineWidth: LINE_WIDTH, lineJoin: "round" } as const;
    const roundRect: Shape = {
      id: "roundRect",
      type: "path",
      z: "V",
      d: "M130 100L270 100A30 30 0 0 1 300 130L300 220A30 30 0 0 1 270 250L130 250A30 30 0 0 1 100 220L100 130A30 30 0 0 1 130 100Z",
      style,
    };
    const ellipse: Shape = {
      id: "ellipse",
      type: "path",
      z: "l",
      d: "M700 200A150 100 0 0 1 400 200A150 100 0 0 1 700 200Z",
      style,
    };
    const b = start(roundRect, ellipse);
    const top: Xy[] = [
      [200, 70],
      [200, 130],
    ];
    drag(b, ...top);
    drag(b, [550, 70], [550, 130]);
    const shapes = saved(b);
    expect(shapes.map((s) => s.id)).toEqual([roundRect.id, ellipse.id]);
    expectOnTheOutline(dOf(roundRect), shapes.slice(0, 1), top);
    const picture = shown(b);
    expect(isWhite(colorAt(picture, 200, 100))).toBe(true);
    expect(isWhite(colorAt(picture, 550, 100))).toBe(true);
    const cornerRadius = 30;
    const onTheTopLeftCorner = 130 - cornerRadius * Math.SQRT1_2;
    expect(isBlack(colorAt(picture, onTheTopLeftCorner, onTheTopLeftCorner))).toBe(true);
    expect(isWhite(colorAt(picture, 100, 100))).toBe(true);
    expect(isBlack(colorAt(picture, 550, 300))).toBe(true);
  });
});

describe("eraserTool with part on a filled shape", () => {
  const RECT = "M100 100L300 100L300 250L100 250Z";
  const TOP_EDGE: Xy[] = [
    [200, 70],
    [200, 130],
  ];
  const outlineStyle = path("x", "x", "M0 0L1 1").style;

  it("keeps the fill whole and cuts only the outline, which becomes a shape just over it", () => {
    const filled = path("a", "a", RECT, { fillStyle: BLUE });
    const b = start(filled, path("b", "b", "M500 100L700 100"));
    const before = saved(b);
    drag(b, ...TOP_EDGE);
    const shapes = saved(b);
    expect(shapes).toHaveLength(3);
    expect(shapes[0]).toEqual({ ...filled, style: { fillStyle: BLUE } });
    expect(shapes[1]?.style).toEqual(outlineStyle);
    expect(dOf(shapes[1])).toBe(
      `M${200 + REACH} 100L300 100L300 250L100 250L100 100L${200 - REACH} 100`,
    );
    expect([shapes[0]?.id, shapes[2]?.id]).toEqual(["a", "b"]);

    const picture = shown(b);
    expect(isBlue(colorAt(picture, 200, 175))).toBe(true);
    expect(isWhite(colorAt(picture, 200, 100 - LINE_WIDTH / 2 + 1))).toBe(true);
    expect(isBlack(colorAt(picture, 300, 175))).toBe(true);

    expect(b.store.steps).toHaveLength(1);
    b.store.undo();
    expect(saved(b)).toEqual(before);
  });

  it("an outline erased all along leaves the fill alone", () => {
    const small = path("a", "a", "M190 100L210 100L200 110Z", { fillStyle: BLUE });
    const b = start(small);
    drag(b, [180, 105], [220, 105]);
    expect(saved(b)).toEqual([{ ...small, style: { fillStyle: BLUE } }]);
  });

  it("a shape with a fill and no line is left as it is, and makes no undo step", () => {
    const onlyFill = { ...path("a", "a", RECT), style: { fillStyle: BLUE } };
    const b = start(onlyFill);
    drag(b, ...TOP_EDGE);
    drag(b, [150, 175], [250, 175]);
    expect(saved(b)).toEqual([onlyFill]);
    expect(b.store.steps).toEqual([]);
  });

  it("a filled ellipse of shapeTool keeps its fill and loses only the touched part of its outline", () => {
    // What shapeTool writes for a drag from (200, 200) to (500, 400), with the drawing's fill blue
    const ellipse: Shape = {
      id: "ellipse",
      type: "path",
      z: "V",
      d: "M500 300A150 100 0 0 1 200 300A150 100 0 0 1 500 300Z",
      style: { strokeStyle: BLACK, lineWidth: LINE_WIDTH, lineJoin: "round", fillStyle: BLUE },
    };
    const b = start(ellipse);
    const top: Xy[] = [
      [350, 170],
      [350, 230],
    ];
    drag(b, ...top);
    const shapes = saved(b);
    expect(shapes).toHaveLength(2);
    expect(shapes[0]).toEqual({ ...ellipse, style: { fillStyle: BLUE } });
    expect(shapes[1]?.style.fillStyle).toBeUndefined();
    expectOnTheOutline(dOf(ellipse), shapes.slice(1), top);
    const picture = shown(b);
    expect(isBlue(colorAt(picture, 350, 300))).toBe(true);
    expect(isBlack(colorAt(picture, 350, 400))).toBe(true);
  });
});

describe("eraserTool with part and the rest of the drawing", () => {
  it("one drag is one undo step, written at once: undo gives back the one shape", () => {
    const b = start(stroke("a", "a", wave(300, 4)), stroke("b", "b", LINE));
    const before = saved(b);
    const writes: number[] = [];
    const apply = b.store.apply;
    b.store.apply = (patches) => {
      writes.push(Array.isArray(patches) ? patches.length : 1);
      apply(patches);
    };

    drag(b, [250, 200], [250, 400], [450, 400], [450, 200]);
    const after = saved(b);
    expect(after).toHaveLength(6);
    expect(writes).toHaveLength(1);
    expect(b.store.steps).toHaveLength(1);

    b.store.undo();
    expect(saved(b)).toEqual(before);
  });

  it("nothing is written until the pointer is released, and a cancelled drag writes nothing", () => {
    const b = start(stroke("a", "a", LINE));
    const before = saved(b);

    b.down([400, LINE_Y - 30]);
    b.move([400, LINE_Y + 30]);
    expect(saved(b)).toEqual(before);
    expect(isWhite(colorAt(shown(b), 400, LINE_Y))).toBe(true);

    b.cancel();
    expect(saved(b)).toEqual(before);
    expect(isBlack(colorAt(shown(b), 400, LINE_Y))).toBe(true);
    expect(b.store.steps).toEqual([]);
  });

  it("a drag that touches nothing leaves no undo step", () => {
    const b = start(stroke("a", "a", LINE));
    drag(b, [400, 100], [500, 150]);
    expect(b.store.steps).toEqual([]);
  });

  it("the radius can be a function of the press, larger for a finger", () => {
    const radius = (event: PointerEvent): number => (event.pointerType === "touch" ? 40 : 5);
    const b = board([stroke("a", "a", LINE)], radius);
    drag(b, [400, LINE_Y - 20]);
    expect(saved(b)).toHaveLength(1);

    const finger: Who = "touch";
    b.tap([400, LINE_Y - 20], { who: finger });
    expect(saved(b)).toHaveLength(2);
  });

  it("a moved shape is cut where it is shown, and its parts stay moved", () => {
    const b = start(shape("a", "a", { points: [100, 100, 500, 100] }, {}, [1, 0, 0, 1, 50, 200]));
    drag(b, [300, 70], [300, 130]);
    expect(saved(b)).toHaveLength(1);
    drag(b, [350, 270], [350, 330]);
    const parts = saved(b);
    expect(parts.map(pointsOf)).toEqual([
      [100, 100, 300 - REACH, 100],
      [300 + REACH, 100, 500, 100],
    ]);
    expect(parts.map((s) => s.transform)).toEqual([
      [1, 0, 0, 1, 50, 200],
      [1, 0, 0, 1, 50, 200],
    ]);
    const picture = shown(b);
    expect(isWhite(colorAt(picture, 350, 300))).toBe(true);
    expect(isBlack(colorAt(picture, 250, 300))).toBe(true);
    expect(isBlack(colorAt(picture, 450, 300))).toBe(true);
  });

  it("a scaled shape is cut as wide as the radius in drawing units", () => {
    const fourTimesTheSize: Shape["transform"] = [4, 0, 0, 4, 0, 0];
    const b = board(
      [shape("a", "a", { d: "M0 50L100 50" }, { lineWidth: 2 }, fourTimesTheSize)],
      8,
    );
    drag(b, [200, 200]);
    expect(
      saved(b).map((s) =>
        dOf(s)
          .match(/[\d.]+/g)
          ?.map(Number),
      ),
    ).toEqual([
      [0, 50, 47, 50],
      [53, 50, 100, 50],
    ]);
  });

  it("a rotated and scaled shape is cut where it is shown", () => {
    const quarterTurnTwiceTheSizeMovedTo400x100: Shape["transform"] = [0, 2, -2, 0, 400, 100];
    const shownFrom400x100DownTo400x300 = shape(
      "a",
      "a",
      { points: [0, 0, 100, 0] },
      {},
      quarterTurnTwiceTheSizeMovedTo400x100,
    );
    const b = start(shownFrom400x100DownTo400x300);
    expect(isBlack(colorAt(shown(b), 400, 200))).toBe(true);
    drag(b, [370, 200], [430, 200]);
    const parts = saved(b);
    expect(parts).toHaveLength(2);
    const picture = shown(b);
    expect(isWhite(colorAt(picture, 400, 200))).toBe(true);
    expect(isBlack(colorAt(picture, 400, 120))).toBe(true);
    expect(isBlack(colorAt(picture, 400, 280))).toBe(true);
  });

  it("a drawing that was edited is saved and loaded as it is", () => {
    const b = start(
      stroke("a", "a", wave(200, 4)),
      path("b", "b", "M100 350L700 350L700 500L100 500Z"),
    );
    drag(b, [300, 100], [300, 560]);
    const { drawing } = painted(b.store.getScene());
    const text = JSON.stringify(drawing);
    const again = painted(JSON.parse(text)).drawing;
    expect(JSON.stringify(again)).toBe(text);
    expect(again.toSVG()).toBe(drawing.toSVG());
    expect(again.paths).toHaveLength(b.shapes().length);
  });
});

const strokeHit: Hit = {
  test(shape, x, y, tolerance = 0) {
    if (shape.type !== "stroke") throw new Error("only strokes here");
    const p = shape.points;
    const reach = (shape.style.lineWidth ?? 1) / 2 + tolerance;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const at = [p[i] as number, p[i + 1] as number] as Xy;
      if (distanceToSegment([x, y], at, [p[i + 2] as number, p[i + 3] as number]) <= reach) {
        return true;
      }
    }
    return false;
  },
  pick() {
    throw new Error("the part eraser picked a shape");
  },
};

function setup(hit: Hit, ...shapes: Shape[]) {
  const store = fakeStore(shapes, { width: WIDTH, height: HEIGHT });
  const { drafts, press } = toolOn(partEraserTool({ radius: 4 }), store, { hit });
  const shapesNow = () => sorted(store.getScene());
  return { store, press: (first: Sample) => press(first) as Drag, drafts, shapesNow };
}

describe("eraserTool with part as a tool function", () => {
  const thin = (id: string, points: number[]): Shape =>
    stroke(id, `${id}1`, points, { lineWidth: 2 });

  it("the draft updates the shape and puts the other part, and the shape is not written yet", () => {
    const { press, drafts, shapesNow } = setup(canvasHit(), thin("a", [0, 20, 100, 20]));
    const dragging = press(sample(50, 20));
    expect(drafts.at(-1)?.map((p) => p.op)).toEqual(["update", "put"]);
    expect(shapesNow().map(pointsOf)).toEqual([[0, 20, 100, 20]]);

    dragging.move?.([sample(120, 20)]);
    const last = drafts.at(-1) as readonly Patch[];
    expect(last).toHaveLength(1);
    expect(last[0]).toEqual({ op: "update", id: "a", props: { points: [0, 20, 45, 20] } });

    dragging.move?.([sample(-20, 20)]);
    expect(drafts.at(-1)).toEqual([{ op: "delete", id: "a" }]);
    dragging.end?.(sample(-20, 20));
    expect(shapesNow()).toEqual([]);
    expect(drafts.at(-1)).toEqual([]);
  });

  it("the draft is not set again while nothing more is erased", () => {
    const { press, drafts } = setup(canvasHit(), thin("a", [0, 20, 100, 20]));
    const dragging = press(sample(50, 20));
    const count = drafts.length;
    dragging.move?.([sample(50, 21), sample(50, 60), sample(80, 90)]);
    expect(drafts.length).toBe(count);
  });

  it("does not miss a line in between when moved fast", () => {
    const { press, shapesNow } = setup(
      canvasHit(),
      thin("a", [30, 0, 30, 100]),
      thin("b", [60, 0, 60, 100]),
      thin("c", [90, 0, 90, 100]),
    );
    const dragging = press(sample(0, 50));
    dragging.end?.(sample(120, 50));
    expect(shapesNow().map(pointsOf)).toEqual([
      [30, 0, 30, 45],
      [30, 55, 30, 100],
      [60, 0, 60, 45],
      [60, 55, 60, 100],
      [90, 0, 90, 45],
      [90, 55, 90, 100],
    ]);
  });

  it("cancel writes nothing and empties the draft", () => {
    const { store, press, drafts, shapesNow } = setup(canvasHit(), thin("a", [0, 20, 100, 20]));
    const dragging = press(sample(50, 20));
    dragging.cancel?.();
    expect(shapesNow().map(pointsOf)).toEqual([[0, 20, 100, 20]]);
    expect(drafts.at(-1)).toEqual([]);
    expect(store.steps).toEqual([]);
  });

  it("a shape someone else deleted during the drag does not come back", () => {
    const { store, press, shapesNow } = setup(
      canvasHit(),
      thin("a", [0, 20, 100, 20]),
      thin("b", [0, 60, 100, 60]),
    );
    const dragging = press(sample(50, 20));
    dragging.move?.([sample(50, 60)]);
    store.apply({ op: "delete", id: "a" });
    dragging.end?.(sample(50, 60));
    expect(shapesNow().map(pointsOf)).toEqual([
      [0, 60, 45, 60],
      [55, 60, 100, 60],
    ]);
  });

  it("a shape someone else changed during the drag is cut as it is now", () => {
    const { store, press, shapesNow } = setup(canvasHit(), thin("a", [0, 20, 100, 20]));
    const dragging = press(sample(50, 20));
    store.apply({ op: "update", id: "a", props: { points: [0, 60, 100, 60] } });
    dragging.end?.(sample(50, 60));
    expect(shapesNow().map(pointsOf)).toEqual([
      [0, 60, 45, 60],
      [55, 60, 100, 60],
    ]);
  });

  it("what is written has ids and z of their own, and z in the scene format", () => {
    const { press, shapesNow } = setup(
      canvasHit(),
      thin("a", [0, 20, 100, 20]),
      path("p", "b", "M0 40L100 40L100 80Z", { lineWidth: 2 }),
    );
    const dragging = press(sample(50, 0));
    dragging.end?.(sample(50, 100));
    const shapes = shapesNow();
    expect(shapes).toHaveLength(4);
    expect(new Set(shapes.map((s) => s.id)).size).toBe(4);
    expect(new Set(shapes.map((s) => s.z)).size).toBe(4);
    for (const s of shapes) expect(s.z).toMatch(Z_FORMAT);
    expect(shapes.map((s) => s.type)).toEqual(["stroke", "stroke", "path", "path"]);
  });
});

describe("eraserTool with part: speed", () => {
  const WARM_UP = 10;
  const MOVES = 100;

  function measure(name: string, begin: () => Drag, point: (i: number) => Sample): void {
    const { median, p95, report } = bestOfRounds("shapes", 3, MOVE_LIMITS, () => {
      const dragging = begin();
      const times: number[] = [];
      for (let i = 1; i <= WARM_UP + MOVES; i++) {
        const t = performance.now();
        dragging.move?.([point(i)]);
        if (i > WARM_UP) times.push(performance.now() - t);
      }
      dragging.cancel?.();
      return times;
    });
    console.log(`${name}: ${report}`);
    expect(p95).toBeLessThan(MOVE_LIMITS.p95);
    expect(median).toBeLessThan(MOVE_LIMITS.median);
  }

  function dragAll(begin: () => Drag, point: (i: number) => Sample): void {
    const dragging = begin();
    for (let i = 1; i <= WARM_UP + MOVES; i++) dragging.move?.([point(i)]);
    dragging.end?.(point(WARM_UP + MOVES));
  }

  it("even when tracing 2000 shapes (a drawing near the limit), a typical move fits in a 16ms frame", () => {
    const shapes = Array.from({ length: 2000 }, (_, i) => {
      const x = (i % 50) * 8;
      const y = Math.floor(i / 50) * 8;
      return stroke(`s${i}`, `${i}1`, [x, y, x + 6, y + 3, x + 2, y + 7], { lineWidth: 2 });
    });
    const { press, shapesNow } = setup(strokeHit, ...shapes);
    const begin = () => press(sample(0, 0));
    const along = (i: number) => sample(i * 4, i * 3);
    measure("part eraser move, 2000 shapes", begin, along);
    expect(shapesNow()).toHaveLength(2000);
    dragAll(begin, along);
    expect(shapesNow().length).not.toBe(2000);
  });

  it("a drag over 50 strokes of 300 points each fits in a 16ms frame", () => {
    const shapes = Array.from({ length: 50 }, (_, i) =>
      stroke(`s${i}`, `${i}1`, wave(100 + i * 8, 2), { lineWidth: 2 }),
    );
    expect(pointsOf(shapes[0]).length / 2).toBeGreaterThan(300);
    const { press, shapesNow } = setup(strokeHit, ...shapes);
    const begin = () => press(sample(100, 40));
    const across = (i: number): Sample => sample(100 + i * 3, 40 + i * 5);
    measure("part eraser move, 50 long strokes", begin, across);
    expect(shapesNow()).toHaveLength(50);
    dragAll(begin, across);
    expect(shapesNow().length).toBeGreaterThanOrEqual(100);
  });
});
