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

const trace = (of: Picture, options?: Parameters<typeof traceImage>[1]) =>
  traceImage(asImage(of), options);
const outlinesOf = (shape: ShapeDraft | undefined): string[] =>
  String(shape?.d).split("M").slice(1);
const isClosed = (shape: ShapeDraft | undefined) =>
  outlinesOf(shape).every((outline) => /z$/i.test(outline));

const twoSquares = () => {
  const [a, b] = [inBox(10, 10, 30, 30), inBox(50, 10, 70, 30)];
  return picture(80, 40, (x, y) => (a(x, y) || b(x, y) ? 0 : 255));
};
const groupOf = (shapes: readonly ShapeDraft[]) => shapes[0]?.groups?.[0];

describe("what becomes a shape", () => {
  it.each([
    ["white", 255],
    ["black", 0],
  ])("nothing of a picture that is all %s", async (_, gray) => {
    expect(await trace(picture(60, 40, () => gray))).toEqual([]);
  });

  it("nothing of paper with uneven light and grain", async () => {
    const grain = (x: number, y: number) => ((x * 7919 + y * 104729) % 13) - 6;
    const paper = picture(400, 300, (x, y) => 230 - (x + y) / 7 + grain(x, y));
    expect(await trace(paper)).toEqual([]);
  });

  const slowOnBusyMachine = { timeout: 30_000 };
  const lightPaper = (isLine: (x: number, y: number) => boolean) => {
    let seed = 1;
    // seed * 48271 % 2147483647, but within int32: a larger product makes the picture 5 times slower
    const grain = () => {
      seed = 48271 * (seed % 44488) - 3399 * ((seed / 44488) | 0);
      if (seed < 0) seed += 2147483647;
      return (seed % 15) - 7;
    };
    return picture(2000, 1500, (x, y) => {
      const v = isLine(x, y) ? 90 : Math.round(235 - x / 40);
      return [v + 2 + grain(), v - 1 + grain(), v - 9 + grain()];
    });
  };

  it(
    "nothing of plain light paper the size of a photo, with grain in every pixel",
    slowOnBusyMachine,
    async () => {
      expect(await trace(lightPaper(() => false))).toEqual([]);
    },
  );

  it("only the dark line on that paper", slowOnBusyMachine, async () => {
    const shapes = await trace(lightPaper(inBox(300, 700, 1700, 706)));
    expect(shapes).toHaveLength(1);
    expect(shapes[0]?.d).toMatch(/^M(299|300)(\.\d+)? (699|700)/);
  });

  it("one closed shape of a square, in its place and color", async () => {
    const isInk = inBox(20, 10, 50, 40);
    const shapes = await trace(picture(80, 60, (x, y) => (isInk(x, y) ? 0x22 : 255)));
    expect(shapes).toEqual([
      { d: expect.stringMatching(/^M20 10/), style: { fillStyle: "#222222" } },
    ]);
    expect(isClosed(shapes[0])).toBe(true);
    expect(shapes[0]?.d).not.toMatch(/c/i);
  });

  it('one shape with a hole of an "O", the hole the other way around', async () => {
    const between = (x: number, y: number) => {
      const r = Math.hypot(x - 49.5, y - 49.5);
      return r < 40 && r > 20;
    };
    const shapes = await trace(picture(100, 100, (x, y) => (between(x, y) ? 0 : 255)));
    expect(shapes).toHaveLength(1);
    expect(outlinesOf(shapes[0])).toHaveLength(2);
    expect(isClosed(shapes[0])).toBe(true);
  });

  it("only the line on a gradient", async () => {
    const isInk = inBox(60, 140, 340, 148);
    const shapes = await trace(picture(400, 300, (x, y) => (isInk(x, y) ? 20 : 240 - (x + y) / 6)));
    expect(shapes).toHaveLength(1);
    expect(outlinesOf(shapes[0])).toHaveLength(1);
  });

  it("not a speck, unless every detail is asked for", async () => {
    const [square, speck] = [inBox(10, 10, 40, 40), inBox(60, 20, 62, 21)];
    const speckled = picture(80, 60, (x, y) => (square(x, y) || speck(x, y) ? 0 : 255));
    expect(await trace(speckled)).toHaveLength(1);
    expect(await trace(speckled, { detail: 1 })).toHaveLength(2);
  });
});

describe("the group", () => {
  it("is the same one group for every shape, and another one each time", async () => {
    const first = await trace(twoSquares());
    expect(first).toHaveLength(2);
    expect(first.map((shape) => shape.groups)).toEqual([[groupOf(first)], [groupOf(first)]]);
    expect(groupOf(first)).toBeTruthy();
    expect(groupOf(await trace(twoSquares()))).not.toBe(groupOf(first));
  });

  it("is not there for one shape", async () => {
    const isInk = inBox(5, 5, 20, 20);
    const [shape] = await trace(picture(30, 30, (x, y) => (isInk(x, y) ? 0 : 255)));
    expect(shape).not.toHaveProperty("groups");
  });
});

it("puts the smallest areas in one shape over the limit, and leaves none out", async () => {
  const [columns, rows] = [30, 20];
  const isInk = (x: number, y: number) => x % 10 >= 3 && y % 10 >= 3 && x < 300 && y < 200;
  const shapes = await trace(
    picture(columns * 10 + 3, rows * 10 + 3, (x, y) => (isInk(x, y) ? 0 : 255)),
  );
  expect(shapes).toHaveLength(MOST_SHAPES_DRAGGED_AT_30_FPS);
  const starts = shapes.flatMap((shape) => (shape.d as string).match(/M[\d.]+ [\d.]+/g) ?? []);
  expect(new Set(starts).size).toBe(columns * rows);
  expect(shapes.every(isClosed)).toBe(true);
});

describe("the limits, with every method", () => {
  const METHODS = ["areas", "lineart", "photo"] as const;
  const LONGEST_PATH = 60_000;
  const onPaper = (colorAt: (x: number, y: number) => number) => {
    const [width, height] = [500, 400];
    const isOn = inBox(10, 10, width - 10, height - 10);
    return picture(width, height, (x, y) => {
      const color = isOn(x, y) ? colorAt(x, y) : 0xffffff;
      return [color >> 16, (color >> 8) & 255, color & 255];
    });
  };
  const isWithin = (shapes: readonly ShapeDraft[]) => {
    expect(shapes.length).toBeGreaterThan(0);
    expect(shapes.length).toBeLessThanOrEqual(MOST_SHAPES_DRAGGED_AT_30_FPS);
    for (const { d } of shapes) expect(String(d).length).toBeLessThanOrEqual(LONGEST_PATH);
  };

  describe.each(METHODS)("%s", (method) => {
    it.each([2, 6])("of a page full of dots (colors: %i)", { timeout: 30_000 }, async (colors) => {
      const inks = [0x111111, 0xd02020, 0x2040c0, 0x208040, 0xe0a010];
      const dots = onPaper((x, y) =>
        x % 7 > 3 || y % 7 > 3
          ? 0xffffff
          : (inks[(Math.floor(x / 7) * 3 + Math.floor(y / 7)) % inks.length] as number),
      );
      isWithin(await trace(dots, { method, colors, detail: 1 }));
    });

    it("of a net whose lines are all one area", { timeout: 30_000 }, async () => {
      const wave = (v: number) => Math.round(2 * Math.sin(v / 3));
      const net = onPaper((x, y) =>
        (x + wave(y)) % 9 < 3 || (y + wave(x)) % 9 < 3 ? 0 : 0xffffff,
      );
      isWithin(await trace(net, { method, detail: 1 }));
    });

    it("of short lines in every direction", { timeout: 30_000 }, async () => {
      const dashes = onPaper((x, y) => {
        const [across, down] = [(x % 16) - 8, (y % 16) - 8];
        const turn = Math.floor(x / 16) + Math.floor(y / 16) * 7;
        const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
        const isOn = Math.abs(across * sin - down * cos) < 1.5;
        return isOn && Math.abs(across * cos + down * sin) < 6 ? 0 : 0xffffff;
      });
      isWithin(await trace(dashes, { method }));
    });

    it("stops on the way when the signal is aborted", async () => {
      const controller = new AbortController();
      const tracing = trace(twoSquares(), { method, signal: controller.signal });
      controller.abort();
      await expect(tracing).rejects.toMatchObject({ name: "AbortError" });
    });
  });
});

describe("one area with too many holes for one path", () => {
  it.each(["areas", "photo"] as const)(
    "keeps every hole (%s)",
    { timeout: 30_000 },
    async (method) => {
      const [width, height, step] = [900, 600, 14];
      const isOn = inBox(10, 10, width - 10, height - 10);
      const squared = picture(width, height, (x, y) =>
        isOn(x, y) && (x % step < 4 || y % step < 4) ? 0 : 255,
      );
      const shapes = await trace(squared, { method, colors: 2 });
      const black = shapes.filter(({ style }) => style?.fillStyle === "#000000");
      const outlines = black.flatMap(({ d }) => String(d).match(/M/g) ?? []);
      const holes = Math.floor((width - 20) / step) * Math.floor((height - 20) / step);
      expect(black.length).toBeGreaterThan(1);
      expect(outlines.length).toBeGreaterThan(holes * 0.95);
      for (const { d } of shapes) expect(String(d).length).toBeLessThanOrEqual(60_000);
    },
  );
});

describe("the options", () => {
  it("stops when the signal is aborted, before or on the way", async () => {
    await expect(trace(twoSquares(), { signal: AbortSignal.abort() })).rejects.toMatchObject({
      name: "AbortError",
    });
    const controller = new AbortController();
    const tracing = trace(twoSquares(), { signal: controller.signal });
    controller.abort();
    await expect(tracing).rejects.toMatchObject({ name: "AbortError" });
  });

  it.each([
    { colors: 1 },
    { colors: 17 },
    { colors: 2.5 },
    { detail: -0.1 },
    { detail: 2 },
    { detail: Number.NaN },
    { method: "corners" },
    { method: "lines" },
    { method: "toString" },
  ])("refuses %o", async (options) => {
    await expect(trace(twoSquares(), options as never)).rejects.toThrow(RangeError);
  });

  it("refuses what is not a picture that has loaded", async () => {
    await expect(traceImage(null as never)).rejects.toThrow(TypeError);
    await expect(traceImage({ width: 0, height: 0 } as never)).rejects.toThrow("has no size");
  });
});
