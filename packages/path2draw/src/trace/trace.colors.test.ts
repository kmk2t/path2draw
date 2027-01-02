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
import { MOST_SHAPES_DRAGGED_AT_30_FPS } from "./trace-areas.ts";

beforeEach(stubCanvasOfPictures);
afterEach(() => vi.unstubAllGlobals());

type Rgb = readonly [number, number, number];

const WHITE: Rgb = [255, 255, 255];
const RED: Rgb = [220, 40, 40];
const BLUE: Rgb = [30, 70, 180];
const YELLOW: Rgb = [250, 200, 20];
const GREEN: Rgb = [30, 140, 60];
const BLACK: Rgb = [20, 20, 20];

const trace = (of: Picture, colors = 3) => traceImage(asImage(of), { colors });

const rgbOf = (shape: ShapeDraft): Rgb => {
  const hex = String(shape.style?.fillStyle);
  return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as unknown as Rgb;
};
const isNear = (shape: ShapeDraft, color: Rgb, within = 6) =>
  rgbOf(shape).every((v, c) => Math.abs(v - (color[c] as number)) <= within);

function startsOf(shape: ShapeDraft): [number, number][] {
  const starts: [number, number][] = [];
  let [x, y] = [0, 0];
  for (const outline of String(shape.d).split(/(?=m)/i)) {
    const [dx, dy] = (outline.match(/-?(\d*\.)?\d+/g) ?? []).map(Number) as [number, number];
    [x, y] = outline.startsWith("m") ? [x + dx, y + dy] : [dx, dy];
    starts.push([x, y]);
  }
  return starts;
}

function rightmostOf(shape: ShapeDraft): number {
  let [x, start, right] = [0, 0, -Infinity];
  for (const [, type = "", rest = ""] of String(shape.d).matchAll(/([a-z])([^a-z]*)/gi)) {
    if (type === "z") x = start;
    const numbers = (rest.match(/-?(\d*\.)?\d+/g) ?? []).map(Number);
    const step = type === "c" ? 6 : 2;
    for (let i = 0; i + step <= numbers.length; i += step) {
      x = (type === "M" ? 0 : x) + (numbers[i + step - 2] as number);
      if (type === "M") start = x;
      right = Math.max(right, x);
    }
  }
  return right;
}

const boxes = (
  width: number,
  height: number,
  ...painted: (readonly [color: Rgb, box: ReturnType<typeof inBox>])[]
) => picture(width, height, (x, y) => painted.findLast(([, has]) => has(x, y))?.[0] ?? WHITE);

const redAndBlue = () =>
  boxes(120, 80, [RED, inBox(10, 10, 60, 70)], [BLUE, inBox(80, 20, 110, 50)]);

function blurred({ width, height, data }: Picture): Picture {
  return picture(width, height, (x, y) => {
    const sum = [0, 0, 0];
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        const across = Math.min(width - 1, Math.max(0, x + dx));
        const down = Math.min(height - 1, Math.max(0, y + dy));
        for (let c = 0; c < 3; c++)
          (sum[c] as number) += data[(down * width + across) * 4 + c] ?? 0;
      }
    }
    return sum.map((v) => Math.round(v / 25)) as unknown as Rgb;
  });
}

describe("a few colors", () => {
  it("is one shape of each color but the background's, in that color", async () => {
    const shapes = await trace(redAndBlue());
    expect(shapes).toHaveLength(2);
    expect(isNear(shapes[0] as ShapeDraft, RED)).toBe(true);
    expect(isNear(shapes[1] as ShapeDraft, BLUE)).toBe(true);
  });

  it("puts the color that covers more below, whatever its place", async () => {
    const shapes = await trace(
      boxes(120, 80, [BLUE, inBox(5, 5, 30, 30)], [RED, inBox(45, 5, 115, 75)]),
    );
    expect(shapes.map((shape) => isNear(shape, RED))).toEqual([true, false]);
  });

  it("is one group for every color, without groups inside", async () => {
    const shapes = await trace(redAndBlue());
    const [id] = shapes[0]?.groups ?? [];
    expect(id).toBeTruthy();
    expect(shapes.map((shape) => shape.groups)).toEqual(shapes.map(() => [id]));
  });

  it("fills the color below under the one on top, so that no seam shows", async () => {
    const shapes = await trace(
      boxes(100, 100, [RED, inBox(10, 10, 90, 90)], [BLUE, inBox(30, 30, 70, 70)]),
    );
    expect(shapes).toHaveLength(2);
    expect(isNear(shapes[0] as ShapeDraft, RED)).toBe(true);
    expect(startsOf(shapes[0] as ShapeDraft)).toHaveLength(1);
    expect(isNear(shapes[1] as ShapeDraft, BLUE)).toBe(true);
  });

  it("makes no shape of the mix of colors along a soft edge", async () => {
    const sharp = boxes(160, 100, [BLACK, inBox(10, 10, 70, 90)], [RED, inBox(70, 10, 150, 90)]);
    const shapes = await trace(blurred(sharp), 16);
    expect(shapes).toHaveLength(2);
    expect(shapes.some((shape) => isNear(shape, RED))).toBe(true);
    expect(shapes.some((shape) => isNear(shape, BLACK))).toBe(true);
  });

  it("makes one shape of a grainy area, also with more colors than it has", async () => {
    const isInk = inBox(20, 20, 180, 130);
    const grain = (x: number, y: number) => ((x * 7919 + y * 104729) % 17) - 8;
    const grainy = picture(200, 150, (x, y) => {
      const own: Rgb = isInk(x, y) ? RED : [235, 235, 235];
      return own.map((v) => v + grain(x, y)) as unknown as Rgb;
    });
    const shapes = await trace(grainy, 16);
    expect(shapes).toHaveLength(1);
    expect(isNear(shapes[0] as ShapeDraft, RED)).toBe(true);
  });

  it("keeps the color of a thin line", async () => {
    const shapes = await trace(
      boxes(120, 80, [BLACK, inBox(10, 10, 60, 70)], [RED, inBox(80, 10, 82, 70)]),
    );
    expect(shapes).toHaveLength(2);
    expect(isNear(shapes[1] as ShapeDraft, RED)).toBe(true);
  });

  it("keeps the color of a thin outline around a fill", async () => {
    const shapes = await trace(
      boxes(120, 80, [BLACK, inBox(20, 10, 90, 70)], [RED, inBox(23, 13, 87, 67)]),
      8,
    );
    expect(shapes.map((shape) => [isNear(shape, BLACK), isNear(shape, RED)])).toContainEqual([
      true,
      false,
    ]);
    expect(shapes).toHaveLength(2);
  });

  it("keeps a small area of a paler shade of a large color", async () => {
    const GRAY: Rgb = [170, 170, 170];
    const shapes = await trace(
      boxes(200, 100, [BLACK, inBox(10, 10, 120, 90)], [GRAY, inBox(150, 30, 180, 60)]),
      16,
    );
    expect(shapes).toHaveLength(2);
    expect(isNear(shapes[1] as ShapeDraft, GRAY)).toBe(true);
  });

  it("keeps the half-clear edge of black on a clear background in its place", async () => {
    const onNothing = picture(60, 40, (x, y) => {
      if (!inBox(10, 10, 41, 30)(x, y)) return [0, 0, 0, 0];
      return x === 40 ? [0, 0, 0, 160] : [0, 0, 0, 255];
    });
    const [shape] = await trace(onNothing);
    const right = rightmostOf(shape as ShapeDraft);
    expect(right).toBeGreaterThan(40.4);
    expect(right).toBeLessThan(40.85);
  });

  it("keeps pens apart on paper with uneven light", async () => {
    const [red, blue] = [inBox(40, 60, 360, 72), inBox(40, 200, 360, 212)];
    const paper = picture(400, 300, (x, y) => {
      const light = 1 - (x + y) / 1400;
      const own: Rgb = red(x, y) ? RED : blue(x, y) ? BLUE : [235, 232, 225];
      return own.map((v) => Math.round(v * light)) as unknown as Rgb;
    });
    const shapes = await trace(paper, 8);
    expect(shapes).toHaveLength(2);
    expect(shapes.map((shape) => rgbOf(shape)[0] > rgbOf(shape)[2]).sort()).toEqual([false, true]);
  });

  it("leaves the clear parts of a picture out, and keeps its white", async () => {
    const [ring, middle] = [inBox(10, 10, 90, 90), inBox(30, 30, 70, 70)];
    const onNothing = picture(100, 100, (x, y) =>
      middle(x, y) ? WHITE : ring(x, y) ? RED : [0, 0, 0, 0],
    );
    const shapes = await trace(onNothing);
    expect(shapes).toHaveLength(2);
    expect(isNear(shapes[1] as ShapeDraft, WHITE)).toBe(true);
  });

  it("keeps a thin line of uneven strength in one shape of one color", async () => {
    const strength = (x: number) => [1, 0.75, 0.55][Math.floor(x / 15) % 3] as number;
    const faded = (color: Rgb, x: number) =>
      color.map((v) => Math.round(255 + (v - 255) * strength(x))) as unknown as Rgb;
    const isLine = inBox(10, 20, 190, 23);
    const shapes = await trace(
      picture(200, 40, (x, y) => (isLine(x, y) ? faded(BLUE, x) : WHITE)),
      8,
    );
    expect(shapes).toHaveLength(1);
  });

  it.each(["areas", "lineart"] as const)(
    "gives all that one pen drew the same color on paper with uneven light (%s)",
    async (method) => {
      const pens = [RED, BLUE, GREEN];
      const paper = picture(600, 400, (x, y) => {
        const light = 1 - (x + y) / 1800;
        const row = Math.floor(y / 40);
        const isInk = x % 100 >= 20 && y % 40 >= 15 && y % 40 < 24 && row < 9;
        const own = isInk ? (pens[row % pens.length] as Rgb) : [235, 232, 225];
        return own.map((v) => Math.round(v * light)) as unknown as Rgb;
      });
      const shapes = await traceImage(asImage(paper), { method, colors: 4 });
      expect(shapes.length).toBeGreaterThan(40);
      const colors = shapes.map(({ style }) => style?.fillStyle ?? style?.strokeStyle);
      expect(new Set(colors).size).toBe(pens.length);
    },
  );

  it("makes one color of a pen under a light that changes", async () => {
    const [bright, dim] = [inBox(20, 40, 190, 60), inBox(210, 40, 380, 60)];
    const paper = picture(400, 100, (x, y) => {
      const ink = bright(x, y) ? [40, 40, 40] : dim(x, y) ? [80, 80, 80] : [230, 230, 230];
      return ink as unknown as Rgb;
    });
    const shapes = await trace(paper, 8);
    expect(new Set(shapes.map((shape) => shape.style?.fillStyle)).size).toBeLessThanOrEqual(2);
    expect(shapes).toHaveLength(2);
  });

  it.each([3, 6, 16])(
    "finds the colors on paper that lies on a desk (colors: %i)",
    async (most) => {
      const [sheet, blue, yellow] = [
        inBox(20, 20, 380, 280),
        inBox(60, 60, 180, 220),
        inBox(220, 60, 340, 220),
      ];
      const photo = picture(400, 300, (x, y) => {
        if (!sheet(x, y)) return y % 7 < 2 ? [107, 74, 47] : [70, 48, 30];
        const light = y < 110 ? 0.75 : 1;
        const own: Rgb = blue(x, y) ? BLUE : yellow(x, y) ? YELLOW : [235, 232, 225];
        return own.map((v) => Math.round(v * light)) as unknown as Rgb;
      });
      const shapes = await trace(photo, most);
      const startsIn = (has: ReturnType<typeof inBox>, isColor: (color: Rgb) => boolean) =>
        shapes.some(
          (shape) => isColor(rgbOf(shape)) && startsOf(shape).some(([x, y]) => has(x, y + 1)),
        );
      expect(startsIn(inBox(55, 55, 185, 225), ([r, , b]) => b > r + 50)).toBe(true);
      expect(startsIn(inBox(215, 55, 345, 225), ([r, , b]) => r > b + 50)).toBe(true);
    },
  );

  it("is nothing of light paper with lighter marks on it", async () => {
    const isMark = (x: number, y: number) => x % 20 < 4 && y % 20 < 10;
    const paper = picture(400, 300, (x, y) => (isMark(x, y) ? 250 : 220 - Math.floor(x / 10)));
    expect(await trace(paper, 8)).toEqual([]);
  });

  it.each([3, 16])("is nothing of a picture of one color (colors: %i)", async (colors) => {
    expect(
      await trace(
        picture(60, 40, () => RED),
        colors,
      ),
    ).toEqual([]);
  });
});

it("stays under the limit with many areas, and never joins two colors", async () => {
  const inks = [RED, BLUE, GREEN, BLACK, YELLOW];
  const [columns, rows] = [30, 25];
  const inkAt = (x: number, y: number) =>
    inks[(Math.floor(x / 10) + Math.floor(y / 10)) % inks.length] as Rgb;
  const shapes = await trace(
    picture(columns * 10 + 3, rows * 10 + 3, (x, y) =>
      x % 10 >= 3 && y % 10 >= 3 && x < columns * 10 && y < rows * 10 ? inkAt(x, y) : WHITE,
    ),
    6,
  );
  expect(shapes.length).toBeLessThanOrEqual(MOST_SHAPES_DRAGGED_AT_30_FPS);
  let outlines = 0;
  for (const shape of shapes) {
    for (const [x, y] of startsOf(shape)) {
      outlines++;
      expect(isNear(shape, inkAt(x, y + 1))).toBe(true);
    }
  }
  expect(outlines).toBe(columns * rows);
});
