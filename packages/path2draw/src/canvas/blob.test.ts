import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { storeOf } from "../../testing/scenes.ts";
import type { Scene } from "../core/types.ts";
import { fitPixels, type RenderToBlobOptions, renderToBlob as toBlob } from "./blob.ts";

const renderToBlob = (scene: Scene, options: RenderToBlobOptions = {}) =>
  toBlob(scene, options, () => storeOf(scene).inModule.painter.atRest());

const MAX_AREA = 16_777_216;
const MAX_SIDE = 16_384;

describe("fitPixels", () => {
  it("rounds the size times the scale when it fits, as before", () => {
    expect(fitPixels(800, 600, 2)).toEqual({ width: 1600, height: 1200 });
    expect(fitPixels(10.4, 10.6, 1)).toEqual({ width: 10, height: 11 });
    expect(fitPixels(0.1, 0.1, 1)).toEqual({ width: 1, height: 1 });
    expect(fitPixels(4096, 4096, 1)).toEqual({ width: 4096, height: 4096 });
    expect(fitPixels(16_384, 1, 1)).toEqual({ width: 16_384, height: 1 });
  });

  it("lowers the scale until the area is at most 16,777,216 pixels", () => {
    const { width, height } = fitPixels(4000, 4000, 2);
    expect(width * height).toBeLessThanOrEqual(MAX_AREA);
    expect(width * height).toBeGreaterThan(MAX_AREA * 0.99);
    expect(width).toBe(height);
  });

  it("lowers the scale until a side is at most 16,384 pixels", () => {
    const { width, height } = fitPixels(20_000, 100, 1);
    expect(width).toBe(MAX_SIDE);
    expect(height).toBe(Math.floor(100 * (MAX_SIDE / 20_000)));
  });

  it("fits both limits at once, whichever is reached first", () => {
    for (const [w, h, scale] of [
      [3000, 3000, 3],
      [100_000, 500, 1],
      [500, 100_000, 4],
      [123_456, 98_765, 10],
      [8191.4, 2048.4, 1.0001],
    ] as const) {
      const size = fitPixels(w, h, scale);
      expect(size.width).toBeLessThanOrEqual(MAX_SIDE);
      expect(size.height).toBeLessThanOrEqual(MAX_SIDE);
      expect(size.width * size.height).toBeLessThanOrEqual(MAX_AREA);
      expect(size.width).toBeGreaterThanOrEqual(1);
      expect(size.height).toBeGreaterThanOrEqual(1);
    }
  });

  it("keeps a pixel on a side that would be rounded away", () => {
    expect(fitPixels(1_000_000, 1, 1)).toEqual({ width: MAX_SIDE, height: 1 });
  });
});

describe("renderToBlob", () => {
  afterEach(() => vi.unstubAllGlobals());

  beforeEach(() => vi.stubGlobal("Path2D", class {}));

  function stubOffscreen() {
    const sizes: [number, number][] = [];
    const scales: [number, number][] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, key) =>
        key === "scale"
          ? (x: number, y: number) => scales.push([x, y])
          : (target[key as string] ?? (() => undefined)),
      set: (target, key, value) => Reflect.set(target, key, value),
    });
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        constructor(width: number, height: number) {
          sizes.push([width, height]);
        }
        getContext() {
          return ctx;
        }
        convertToBlob() {
          return Promise.resolve(new Blob());
        }
      },
    );
    return { sizes, scales };
  }

  const scene = (width: number, height: number): Scene => ({
    schema: 2,
    width,
    height,
    shapes: {},
  });

  it("makes the image of the size times the scale when it fits", async () => {
    const { sizes } = stubOffscreen();
    await renderToBlob(scene(800, 600), { scale: 2 });
    expect(sizes).toEqual([[1600, 1200]]);
  });

  it("lowers the scale of a too large image, and draws the whole drawing on it", async () => {
    const { sizes, scales } = stubOffscreen();
    await renderToBlob(scene(10_000, 5_000), { scale: 2 });
    const [[width, height]] = sizes as [[number, number]];
    expect(width).toBeLessThanOrEqual(MAX_SIDE);
    expect(width * height).toBeLessThanOrEqual(MAX_AREA);
    expect(scales[0]?.[0]).toBeCloseTo(width / 10_000);
    expect(scales[0]?.[1]).toBeCloseTo(height / 5_000);
  });

  it("on an infinite canvas, makes the image of what is drawn, with its top left at the corner", async () => {
    const { sizes, scales } = stubOffscreen();
    const translates: [number, number][] = [];
    const infinite: Scene = {
      ...scene(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY),
      shapes: {
        a: {
          type: "path",
          id: "a",
          z: "G",
          d: "M-50 -20H50V80H-50Z",
          style: { fillStyle: "#000" },
        },
      },
    };
    const ctx = new OffscreenCanvas(1, 1).getContext("2d") as unknown as Record<string, unknown>;
    ctx.translate = (x: number, y: number) => translates.push([x, y]);
    sizes.length = 0;
    await renderToBlob(infinite, { scale: 2 });
    // -50..50 × -20..80, and 16 on each side: 132 × 132 from (-66, -36)
    expect(sizes).toEqual([[264, 264]]);
    expect(scales).toEqual([[2, 2]]);
    expect(translates).toEqual([[66, 36]]);
  });

  it("on an infinite canvas with nothing drawn, makes 1 × 1 unit", async () => {
    const { sizes } = stubOffscreen();
    await renderToBlob(scene(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY));
    expect(sizes).toEqual([[1, 1]]);
  });

  it("waits for the images to be decoded, and draws them", async () => {
    const drawn: unknown[][] = [];
    const decoded: unknown[] = [];
    const sizes: unknown[] = [];
    let finishDecode!: () => void;
    const decode = new Promise<void>((resolve) => {
      finishDecode = resolve;
    });
    vi.stubGlobal(
      "Image",
      class {
        src = "";
        constructor() {
          decoded.push(this);
        }
        decode() {
          return decode;
        }
      },
    );
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, key) =>
        key === "drawImage"
          ? (...args: unknown[]) => drawn.push(args)
          : (target[key as string] ?? (() => undefined)),
      set: (target, key, value) => Reflect.set(target, key, value),
    });
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        constructor(width: number, height: number) {
          sizes.push([width, height]);
        }
        getContext() {
          return ctx;
        }
        convertToBlob() {
          return Promise.resolve(new Blob());
        }
      },
    );
    const withImage: Scene = {
      ...scene(100, 100),
      shapes: {
        i: {
          type: "path",
          id: "i",
          z: "a",
          d: "M0 0H40V30H0Z",
          style: {},
          image: { src: "data:image/png;base64,AAAA", width: 40, height: 30 },
        },
      },
    };
    const blob = renderToBlob(withImage);
    expect(decoded).toHaveLength(1);
    expect(drawn).toEqual([]);
    finishDecode();
    await blob;
    expect(drawn).toEqual([[decoded[0], 0, 0, 40, 30]]);
    expect(sizes).toEqual([[100, 100]]);
  });

  it("still rejects a scale that is not a positive finite number", async () => {
    stubOffscreen();
    await expect(renderToBlob(scene(10, 10), { scale: 0 })).rejects.toThrow(RangeError);
  });
});
