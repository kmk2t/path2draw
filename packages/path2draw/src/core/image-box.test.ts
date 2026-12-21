import { describe, expect, it } from "vitest";
import { boxInArea, pixelsWithin } from "./image-box.ts";

describe("pixelsWithin", () => {
  it("keeps a picture that is within the limit as it is", () => {
    expect(pixelsWithin(640, 480, 2048)).toEqual({ width: 640, height: 480 });
    expect(pixelsWithin(2048, 2048, 2048)).toEqual({ width: 2048, height: 2048 });
  });

  it("scales the longer side down to the limit, and the other side by the same factor", () => {
    expect(pixelsWithin(4096, 2048, 2048)).toEqual({ width: 2048, height: 1024 });
    expect(pixelsWithin(3000, 6000, 2048)).toEqual({ width: 1024, height: 2048 });
  });

  it("rounds to whole pixels, and never gives a side of less than 1", () => {
    expect(pixelsWithin(4001, 1999, 2048)).toEqual({ width: 2048, height: 1023 });
    expect(pixelsWithin(100000, 10, 2048)).toEqual({ width: 2048, height: 1 });
  });
});

describe("boxInArea", () => {
  const sheet = { x: 0, y: 0, width: 800, height: 600 };

  it("makes the picture as large as fits in the area, and puts it in the middle", () => {
    expect(boxInArea(sheet, 100, 100)).toEqual({ width: 600, height: 600, x: 100, y: 0 });
    expect(boxInArea(sheet, 400, 100)).toEqual({ width: 800, height: 200, x: 0, y: 200 });
  });

  it("keeps the proportions of the picture", () => {
    const box = boxInArea(sheet, 3000, 2000);
    expect(box.width / box.height).toBeCloseTo(1.5, 3);
    expect(box).toEqual({ width: 800, height: 533.333, x: 0, y: 33.333 });
  });

  it("is also as large as fits for a picture larger than the area", () => {
    expect(boxInArea(sheet, 4000, 3000)).toEqual({ width: 800, height: 600, x: 0, y: 0 });
  });

  it("is in the middle of an area that does not start at the origin: the part in view of an infinite canvas", () => {
    const area = { x: -120, y: 40, width: 300, height: 200 };
    expect(boxInArea(area, 100, 100)).toEqual({ width: 200, height: 200, x: -70, y: 40 });
  });

  it("is the size of the picture at the corner of an area with no size", () => {
    const nothing = { x: 10, y: 20, width: 0, height: 0 };
    expect(boxInArea(nothing, 64, 48)).toEqual({ width: 64, height: 48, x: 10, y: 20 });
  });
});
