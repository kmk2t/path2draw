import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  asImage,
  inBox,
  type Picture,
  picture,
  stubCanvasOfPictures,
} from "../../testing/picture.ts";
import type { ShapeDraft } from "../publicInterface.ts";
import { traceImage } from "./trace.ts";

beforeEach(stubCanvasOfPictures);
afterEach(() => vi.unstubAllGlobals());

type Isin = (x: number, y: number) => boolean;
type At = readonly [x: number, y: number];

const lineart = (of: Picture, options?: Parameters<typeof traceImage>[1]) =>
  traceImage(asImage(of), { method: "lineart", ...options });
const ink = (width: number, height: number, isInk: Isin) =>
  picture(width, height, (x, y) => (isInk(x, y) ? 0 : 255));

const alongLine =
  ([fromX, fromY]: At, [toX, toY]: At, width: number): Isin =>
  (x, y) => {
    const [dx, dy] = [toX - fromX, toY - fromY];
    const along = ((x + 0.5 - fromX) * dx + (y + 0.5 - fromY) * dy) / (dx * dx + dy * dy);
    const t = Math.min(1, Math.max(0, along));
    return Math.hypot(x + 0.5 - fromX - t * dx, y + 0.5 - fromY - t * dy) <= width / 2;
  };
const anyOf =
  (...parts: Isin[]): Isin =>
  (x, y) =>
    parts.some((isIn) => isIn(x, y));

const isLine = ({ style }: ShapeDraft) => !!style?.strokeStyle && !style.fillStyle;
const widthOf = (shape: ShapeDraft | undefined) => shape?.style?.lineWidth ?? 0;

function endsOf(shape: ShapeDraft): [At, At] {
  const [startX = 0, startY = 0, ...rest] = (String(shape.d).match(/-?(\d*\.)?\d+/g) ?? []).map(
    Number,
  );
  let [x, y] = [startX, startY];
  let i = 0;
  for (const [, type] of String(shape.d)
    .slice(1)
    .matchAll(/([lc])/g)) {
    const step = type === "c" ? 6 : 2;
    x += rest[i + step - 2] as number;
    y += rest[i + step - 1] as number;
    i += step;
  }
  return [
    [startX, startY],
    [x, y],
  ];
}

const lengthOf = (shape: ShapeDraft) => {
  const [from, to] = endsOf(shape);
  return Math.hypot(to[0] - from[0], to[1] - from[1]);
};

describe('the method "lineart"', () => {
  it("makes one line of a line, with its width, its color and round ends", async () => {
    const isInk = inBox(20, 28, 180, 33);
    const shapes = await lineart(picture(200, 60, (x, y) => (isInk(x, y) ? [200, 30, 40] : 255)));
    expect(shapes).toHaveLength(1);
    expect(shapes[0]?.style).toEqual({
      strokeStyle: "#c81e28",
      lineWidth: expect.closeTo(5, 0),
      lineCap: "round",
      lineJoin: "round",
    });
    expect(Math.abs(widthOf(shapes[0]) - 5)).toBeLessThanOrEqual(1);
    expect(lengthOf(shapes[0] as ShapeDraft)).toBeGreaterThan(150);
    expect(shapes[0]?.d).toMatch(/^M[^z]*$/);
  });

  it.each([
    ["upright", [100, 20], [100, 180], [20, 100], [180, 100]],
    ["at a slant", [40, 40], [160, 160], [40, 160], [160, 40]],
    ["at a narrow angle", [20, 70], [180, 130], [20, 130], [180, 70]],
  ] as const)("makes two lines of a cross, %s", async (_, a, b, c, d) => {
    const shapes = await lineart(ink(200, 200, anyOf(alongLine(a, b, 5), alongLine(c, d, 5))));
    expect(shapes).toHaveLength(2);
    const long = Math.min(
      Math.hypot(b[0] - a[0], b[1] - a[1]),
      Math.hypot(d[0] - c[0], d[1] - c[1]),
    );
    for (const shape of shapes) {
      expect(isLine(shape)).toBe(true);
      expect(lengthOf(shape)).toBeGreaterThan(long * 0.9);
      expect(Math.abs(widthOf(shape) - 5)).toBeLessThanOrEqual(1);
    }
  });

  it("makes one closed line of a ring", async () => {
    const shapes = await lineart(
      ink(200, 200, (x, y) => Math.abs(Math.hypot(x - 99.5, y - 99.5) - 60) <= 2.5),
    );
    expect(shapes).toHaveLength(1);
    expect(isLine(shapes[0] as ShapeDraft)).toBe(true);
    expect(shapes[0]?.d).toMatch(/^M[^zM]*z$/);
  });

  it("makes one closed line with four corners of a frame", async () => {
    const [outside, inside] = [inBox(30, 30, 170, 130), inBox(35, 35, 165, 125)];
    const shapes = await lineart(ink(200, 160, (x, y) => outside(x, y) && !inside(x, y)));
    expect(shapes).toHaveLength(1);
    expect(shapes[0]?.d).toMatch(/^M[^zMc]*z$/);
    expect(String(shapes[0]?.d).match(/l/g)).toHaveLength(4);
  });

  it("makes two lines of a T, and the longer one is straight through", async () => {
    const isInk = anyOf(alongLine([20, 40], [180, 40], 5), alongLine([100, 40], [100, 140], 5));
    const shapes = await lineart(ink(200, 160, isInk));
    expect(shapes).toHaveLength(2);
    const lengths = shapes.map(lengthOf).sort((a, b) => b - a);
    expect(lengths[0]).toBeGreaterThan(150);
    expect(lengths[1]).toBeGreaterThan(85);
  });

  it.each([2, 3, 4, 5, 8, 11])("gives a line of %i pixels about that width", async (width) => {
    const [shape] = await lineart(ink(300, 200, alongLine([30, 40], [270, 150], width)));
    expect(Math.abs(widthOf(shape) - width)).toBeLessThanOrEqual(1);
  });

  it("keeps a filled square, and a dot, as an area", async () => {
    const square = await lineart(ink(100, 100, inBox(20, 20, 80, 80)));
    expect(square).toEqual([{ d: expect.any(String), style: { fillStyle: "#000000" } }]);
    const line = alongLine([20, 40], [180, 40], 5);
    const dot: Isin = (x, y) => Math.hypot(x - 100, y - 80) <= 4;
    const shapes = await lineart(ink(200, 120, anyOf(line, dot)));
    expect(shapes.map(isLine)).toEqual([true, false]);
  });

  it("keeps a line along the very edge of the picture", async () => {
    const isLogo = anyOf(inBox(0, 0, 180, 2), inBox(60, 30, 62, 90));
    expect(await lineart(ink(200, 120, isLogo))).toHaveLength(2);
  });

  it("gives the lines and the areas of one pen the same color, above the areas", async () => {
    const [red, blue] = [alongLine([20, 20], [180, 20], 5), alongLine([20, 40], [180, 60], 5)];
    const ball: Isin = (x, y) => Math.hypot(x - 100, y - 120) <= 30;
    const pens = picture(200, 160, (x, y) =>
      red(x, y) || ball(x, y) ? [220, 40, 40] : blue(x, y) ? [30, 70, 180] : 255,
    );
    const shapes = await lineart(pens, { colors: 8 });
    expect(shapes.map(isLine)).toEqual([false, true, true]);
    const [area, ...own] = shapes.map(({ style }) => style?.fillStyle ?? style?.strokeStyle);
    expect(area).toBe("#dc2828");
    expect(own.sort()).toEqual(["#1e46b4", "#dc2828"]);
  });

  it("leaves no hole in the area below a line or a dot", async () => {
    const box = inBox(30, 30, 370, 170);
    const thin = inBox(60, 98, 200, 103);
    const thicker = inBox(200, 94, 340, 107);
    const dot = inBox(100, 60, 103, 62);
    const isBlue = anyOf(thin, thicker, dot);
    const shapes = await lineart(
      picture(400, 200, (x, y) => (isBlue(x, y) ? [30, 70, 180] : box(x, y) ? [220, 40, 40] : 255)),
      { colors: 4 },
    );
    const red = shapes.filter(({ style }) => style?.fillStyle === "#dc2828");
    expect(red).toHaveLength(1);
    expect(String(red[0]?.d).match(/M/g)).toHaveLength(1);
    expect(shapes.some(isLine)).toBe(true);
  });

  it("stops in the middle of a fine net when the signal is aborted", async () => {
    const isOn = inBox(10, 10, 1190, 1190);
    const net = ink(1200, 1200, (x, y) => isOn(x, y) && (x % 5 < 3 || y % 5 < 3));
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 200);
    await expect(lineart(net, { signal: controller.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
  });
});

const WHITE = [255, 255, 255] as const;
const BLACK = [20, 20, 20] as const;
const BLUE = [30, 80, 200] as const;
const YELLOW = [245, 205, 30] as const;
type Rgb = readonly [number, number, number];

const inColors = (width: number, height: number, ...parts: readonly (readonly [Rgb, Isin])[]) =>
  picture(width, height, (x, y) => parts.find(([, isIn]) => isIn(x, y))?.[0] ?? WHITE);

const outlinesOf = ({ d }: ShapeDraft) => String(d).match(/M/g) ?? [];
const colorOf = ({ style }: ShapeDraft) => String(style?.fillStyle ?? style?.strokeStyle);

const isBluish = (shape: ShapeDraft) => {
  const [r = 0, , b = 0] = [1, 3, 5].map((i) =>
    Number.parseInt(colorOf(shape).slice(i, i + 2), 16),
  );
  return b > r + 60;
};

function boxOf(shape: ShapeDraft | undefined) {
  const steps = [...String(shape?.d).matchAll(/([Mlc])([^Mlcz]*)/g)];
  let [x, y] = [0, 0];
  const [across, down]: [number[], number[]] = [[], []];
  for (const [, type, at] of steps) {
    const numbers = (at?.match(/-?(\d*\.)?\d+/g) ?? []).map(Number);
    const [toX = 0, toY = 0] = numbers.slice(-2);
    [x, y] = type === "M" ? [toX, toY] : [x + toX, y + toY];
    across.push(x);
    down.push(y);
  }
  return [Math.min(...across), Math.min(...down), Math.max(...across), Math.max(...down)] as const;
}

const ring =
  (centerX: number, centerY: number, radius: number, width: number): Isin =>
  (x, y) =>
    Math.abs(Math.hypot(x + 0.5 - centerX, y + 0.5 - centerY) - radius) <= width / 2;

describe("the fillings and the lines of a drawing", () => {
  it("makes one area without a hole of strokes with gaps narrower than they are", async () => {
    const [stroke, gap] = [6, 4];
    const isOn = inBox(60, 60, 60 + 10 * (stroke + gap) - gap, 160);
    const hatched: Isin = (x, y) => isOn(x, y) && (x - 60) % (stroke + gap) < stroke;
    const shapes = await lineart(inColors(500, 300, [BLUE, hatched]));
    expect(shapes.map(isLine)).toEqual([false]);
    expect(shapes.flatMap(outlinesOf)).toHaveLength(1);
    const [left, top, right, bottom] = boxOf(shapes[0]);
    for (const apart of [left - 60, top - 60, right - 156, bottom - 160]) {
      expect(Math.abs(apart)).toBeLessThanOrEqual(2);
    }
  });

  it("keeps two lines apart that run side by side, as far apart as they are wide", async () => {
    const pair = anyOf(alongLine([60, 100], [440, 100], 6), alongLine([60, 112], [440, 112], 6));
    const shapes = await lineart(inColors(500, 300, [BLUE, pair]));
    expect(shapes.map(isLine)).toEqual([true, true]);
    for (const shape of shapes) expect(Math.abs(widthOf(shape) - 6)).toBeLessThanOrEqual(1);
  });

  it("makes an area of a blob on a line, with the line on both sides going into it", async () => {
    const line = alongLine([40, 100.5], [460, 100.5], 5);
    const [middle, radius] = [250, 10];
    const blob: Isin = (x, y) => Math.hypot(x + 0.5 - middle, y - 100) <= radius;
    const shapes = await lineart(ink(500, 200, anyOf(line, blob)));
    expect(shapes.map(isLine)).toEqual([false, true, true]);
    const across = shapes.slice(1).flatMap(endsOf);
    const inBlob = across.filter(([x, y]) => Math.hypot(x - middle, y - 100) < radius);
    expect(inBlob).toHaveLength(2);
    expect(Math.min(...across.map(([x]) => x))).toBeLessThan(50);
    expect(Math.max(...across.map(([x]) => x))).toBeGreaterThan(450);
  });

  it("fills all inside a black outline when a part of it is colored in", async () => {
    const outline = ring(200, 150, 90, 5);
    const patch = inBox(150, 100, 250, 180);
    const shapes = await lineart(inColors(400, 300, [BLACK, outline], [BLUE, patch]));
    expect(shapes.map(isLine)).toEqual([false, true]);
    expect(shapes.map(isBluish)).toEqual([true, false]);
    expect(shapes.slice(0, 1).flatMap(outlinesOf)).toHaveLength(1);
    const [left, top, right, bottom] = boxOf(shapes[0]);
    for (const across of [right - left, bottom - top]) {
      expect(across).toBeGreaterThan(174);
      expect(across).toBeLessThan(186);
    }
  });

  it("leaves the inside of a black outline empty when it is white", async () => {
    const shapes = await lineart(inColors(400, 300, [BLACK, ring(200, 150, 90, 5)]));
    expect(shapes.map(isLine)).toEqual([true]);
  });

  it("keeps a black line across a filling whole, above it", async () => {
    const line = alongLine([40, 150], [360, 150], 5);
    const box = inBox(120, 80, 280, 220);
    const shapes = await lineart(inColors(400, 300, [BLACK, line], [BLUE, box]));
    expect(shapes.map(isLine)).toEqual([false, true]);
    expect(shapes.slice(0, 1).flatMap(outlinesOf)).toHaveLength(1);
    expect(Math.max(...shapes.slice(1).map(lengthOf))).toBeGreaterThan(310);
  });

  it("finds as many colors as there are, and no more than asked for", async () => {
    const drawing = inColors(
      500,
      300,
      [BLACK, alongLine([40, 40], [460, 40], 5)],
      [BLUE, inBox(60, 70, 220, 240)],
      [YELLOW, inBox(240, 70, 440, 240)],
    );
    const colorsIn = async (colors?: number) =>
      new Set((await lineart(drawing, colors ? { colors } : {})).map(colorOf)).size;
    expect(await colorsIn()).toBe(3);
    expect(await colorsIn(2)).toBeLessThanOrEqual(2);
  });

  it("gives each drawing on the sheet a group of its own, the larger first", async () => {
    const frame = (left: number, top: number, size: number): Isin => {
      const [outside, inside] = [
        inBox(left, top, left + size, top + size),
        inBox(left + 5, top + 5, left + size - 5, top + size - 5),
      ];
      const across = alongLine([left, top], [left + size, top + size], 5);
      return (x, y) => outside(x, y) && (!inside(x, y) || across(x, y));
    };
    const shapes = await lineart(ink(600, 300, anyOf(frame(40, 100, 60), frame(300, 40, 200))));
    const groups = shapes.map((shape) => shape.groups?.join());
    const [larger, smaller] = [...new Set(groups)];
    expect(new Set(groups).size).toBe(2);
    expect(groups).toEqual([...groups].sort((a) => (a === larger ? -1 : 1)));
    expect(smaller).toBeDefined();
    shapes.forEach((shape, n) => {
      expect(boxOf(shape)[0] >= 300).toBe(groups[n] === larger);
    });
  });

  it("is nothing on empty paper", async () => {
    expect(await lineart(picture(320, 240, (x) => 235 - x / 4))).toEqual([]);
  });
});
