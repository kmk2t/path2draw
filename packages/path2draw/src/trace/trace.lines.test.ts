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

const lines = (of: Picture, options?: Parameters<typeof traceImage>[1]) =>
  traceImage(asImage(of), { method: "lines", ...options });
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

describe('the method "lines"', () => {
  it("makes one line of a line, with its width, its color and round ends", async () => {
    const isInk = inBox(20, 28, 180, 33);
    const shapes = await lines(picture(200, 60, (x, y) => (isInk(x, y) ? [200, 30, 40] : 255)));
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
    const shapes = await lines(ink(200, 200, anyOf(alongLine(a, b, 5), alongLine(c, d, 5))));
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
    const shapes = await lines(
      ink(200, 200, (x, y) => Math.abs(Math.hypot(x - 99.5, y - 99.5) - 60) <= 2.5),
    );
    expect(shapes).toHaveLength(1);
    expect(isLine(shapes[0] as ShapeDraft)).toBe(true);
    expect(shapes[0]?.d).toMatch(/^M[^zM]*z$/);
  });

  it("makes one closed line with four corners of a frame", async () => {
    const [outside, inside] = [inBox(30, 30, 170, 130), inBox(35, 35, 165, 125)];
    const shapes = await lines(ink(200, 160, (x, y) => outside(x, y) && !inside(x, y)));
    expect(shapes).toHaveLength(1);
    expect(shapes[0]?.d).toMatch(/^M[^zMc]*z$/);
    expect(String(shapes[0]?.d).match(/l/g)).toHaveLength(4);
  });

  it("makes two lines of a T, and the longer one is straight through", async () => {
    const isInk = anyOf(alongLine([20, 40], [180, 40], 5), alongLine([100, 40], [100, 140], 5));
    const shapes = await lines(ink(200, 160, isInk));
    expect(shapes).toHaveLength(2);
    const lengths = shapes.map(lengthOf).sort((a, b) => b - a);
    expect(lengths[0]).toBeGreaterThan(150);
    expect(lengths[1]).toBeGreaterThan(85);
  });

  it.each([2, 3, 4, 5, 8, 11])("gives a line of %i pixels about that width", async (width) => {
    const [shape] = await lines(ink(300, 200, alongLine([30, 40], [270, 150], width)));
    expect(Math.abs(widthOf(shape) - width)).toBeLessThanOrEqual(1);
  });

  it("keeps a filled square, and a dot, as an area", async () => {
    const square = await lines(ink(100, 100, inBox(20, 20, 80, 80)));
    expect(square).toEqual([{ d: expect.any(String), style: { fillStyle: "#000000" } }]);
    const line = alongLine([20, 40], [180, 40], 5);
    const dot: Isin = (x, y) => Math.hypot(x - 100, y - 80) <= 4;
    const shapes = await lines(ink(200, 120, anyOf(line, dot)));
    expect(shapes.map(isLine)).toEqual([false, true]);
  });

  it("keeps a line along the very edge of the picture", async () => {
    const isLogo = anyOf(inBox(0, 0, 40, 2), inBox(60, 30, 62, 90));
    expect(await lines(ink(200, 120, isLogo))).toHaveLength(2);
  });

  it("gives the lines and the areas of one pen the same color, above the areas", async () => {
    const [red, blue] = [alongLine([20, 20], [180, 20], 5), alongLine([20, 40], [180, 60], 5)];
    const ball: Isin = (x, y) => Math.hypot(x - 100, y - 120) <= 30;
    const pens = picture(200, 160, (x, y) =>
      red(x, y) || ball(x, y) ? [220, 40, 40] : blue(x, y) ? [30, 70, 180] : 255,
    );
    const shapes = await lines(pens, { colors: 8 });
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
    const shapes = await lines(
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
    await expect(lines(net, { signal: controller.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
  });
});
