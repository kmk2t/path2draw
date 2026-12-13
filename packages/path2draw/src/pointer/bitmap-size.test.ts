import { describe, expect, it } from "vitest";
import { type BitmapSizeInput, bitmapSize } from "./bitmap-size.ts";

const size = (inlineSize: number, blockSize: number) => [{ inlineSize, blockSize }];

const input = (over: Partial<BitmapSizeInput> = {}): BitmapSizeInput => ({
  observed: undefined,
  clientSize: { width: 300, height: 201 },
  pixelRatio: 1,
  maxPixelRatio: 3,
  inlineAxisIsVertical: false,
  ...over,
});

describe("bitmapSize", () => {
  it("is the box in device pixels where the browser reports it", () => {
    expect(
      bitmapSize(
        input({
          observed: {
            devicePixelContentBoxSize: size(376, 251),
            contentBoxSize: size(300.4, 200.7),
          },
          pixelRatio: 1.25,
        }),
      ),
    ).toEqual({ width: 376, height: 251 });
  });

  it("is the fractional CSS size times the ratio, rounded, where there is no device pixel box", () => {
    expect(
      bitmapSize(input({ observed: { contentBoxSize: size(300.4, 200.7) }, pixelRatio: 2.625 })),
    ).toEqual({ width: Math.round(300.4 * 2.625), height: Math.round(200.7 * 2.625) });
  });

  it("is the whole CSS pixels times the ratio before the observer reports", () => {
    expect(bitmapSize(input({ pixelRatio: 2 }))).toEqual({ width: 600, height: 402 });
    expect(bitmapSize(input({ observed: {}, pixelRatio: 2 }))).toEqual({ width: 600, height: 402 });
  });

  it("shrinks the device pixel box by maxPixelRatio over the device pixel ratio", () => {
    expect(
      bitmapSize(
        input({
          observed: { devicePixelContentBoxSize: size(900, 603) },
          pixelRatio: 3,
          maxPixelRatio: 1.5,
        }),
      ),
    ).toEqual({ width: 450, height: 302 });
  });

  it("does not enlarge the box when maxPixelRatio is higher than the device pixel ratio", () => {
    expect(
      bitmapSize(
        input({
          observed: { devicePixelContentBoxSize: size(450, 300) },
          pixelRatio: 1.5,
          maxPixelRatio: 3,
        }),
      ),
    ).toEqual({ width: 450, height: 300 });
  });

  it("limits the CSS size times the ratio by maxPixelRatio", () => {
    expect(
      bitmapSize(
        input({
          observed: { contentBoxSize: size(300.4, 200.7) },
          pixelRatio: 3,
          maxPixelRatio: 1,
        }),
      ),
    ).toEqual({ width: 300, height: 201 });
  });

  it("takes the inline size as the height when the canvas writes vertically", () => {
    expect(
      bitmapSize(
        input({
          observed: { devicePixelContentBoxSize: size(200, 300) },
          inlineAxisIsVertical: true,
        }),
      ),
    ).toEqual({ width: 300, height: 200 });
    expect(
      bitmapSize(
        input({ observed: { contentBoxSize: size(200, 300) }, inlineAxisIsVertical: true }),
      ),
    ).toEqual({ width: 300, height: 200 });
  });

  it("falls back to the next source when a size is empty or not a number", () => {
    expect(
      bitmapSize(
        input({
          observed: { devicePixelContentBoxSize: size(0, 0), contentBoxSize: size(300.4, 200.7) },
        }),
      ),
    ).toEqual({ width: 300, height: 201 });
    expect(
      bitmapSize(
        input({
          observed: {
            devicePixelContentBoxSize: size(Number.NaN, 5),
            contentBoxSize: size(Number.NaN, 5),
          },
        }),
      ),
    ).toEqual({ width: 300, height: 201 });
  });

  it("is never smaller than 1", () => {
    expect(
      bitmapSize(
        input({
          observed: { devicePixelContentBoxSize: size(1, 1) },
          pixelRatio: 3,
          maxPixelRatio: 0.01,
        }),
      ),
    ).toEqual({ width: 1, height: 1 });
  });
});
