import { describe, expect, it } from "vitest";
import { isWholePath, movedPathBoxes, pathBox, readPaths } from "./path-boxes.ts";

const square = (x: number): string => `M${x} 0h10v20h-10Z`;

describe("the boxes of many paths", () => {
  it("gives each path its own box when there are more than go in one call", () => {
    const ds = Array.from({ length: 2500 }, (_, i) => square(i));
    readPaths(ds);
    expect(ds.map(pathBox)).toEqual(ds.map((_, x) => ({ x, y: 0, width: 10, height: 20 })));
  });

  it("keeps the paths apart when one of them has an error, no line or a letter that is not ASCII", () => {
    readPaths(["M0 0L5 5é", square(3000), "M1 1", "x", square(3001)]);
    expect(["M0 0L5 5é", square(3000), "M1 1", "x", square(3001)].map(isWholePath)).toEqual([
      false,
      true,
      true,
      false,
      true,
    ]);
    expect(pathBox("M0 0L5 5é")).toEqual({ x: 0, y: 0, width: 5, height: 5 });
    expect(pathBox("M1 1")).toBeNull();
    expect(pathBox(square(3001))).toEqual({ x: 3001, y: 0, width: 10, height: 20 });
  });

  it("gives the box after the transform of each path that has one", () => {
    expect(
      movedPathBoxes([
        { d: square(0), transform: [2, 0, 0, 3, 5, 6] },
        { d: square(1) },
        { d: square(0), transform: [0, 1, -1, 0, 0, 0] },
      ]),
    ).toEqual([
      { x: 5, y: 6, width: 20, height: 60 },
      { x: 1, y: 0, width: 10, height: 20 },
      { x: -20, y: 0, width: 20, height: 10 },
    ]);
  });
});
