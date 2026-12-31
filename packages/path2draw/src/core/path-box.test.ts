import { describe, expect, it } from "vitest";
import { passPathBox, pathBox, readPath, setPathBox } from "./path-box.ts";
import type { PathShape } from "./types.ts";

const square = (x: number): PathShape => ({
  id: "a",
  type: "path",
  z: "V",
  d: `M${x} 0h10v20h-10Z`,
  style: {},
});

describe("readPath", () => {
  it("gives the error with the box of what is before it, and no box without a line", () => {
    expect(readPath("M0 0L5 5 x")).toEqual({
      error: { index: 9, message: expect.any(String) },
      box: { x: 0, y: 0, width: 5, height: 5 },
    });
    expect(readPath("M1 1")).toEqual({ error: null, box: null });
  });
});

describe("pathBox", () => {
  it("gives the box of the curve before the transform, the same one each time", () => {
    const shape: PathShape = { ...square(1), transform: [2, 0, 0, 2, 0, 0] };
    const box = pathBox(shape);
    expect(box).toEqual({ x: 1, y: 0, width: 10, height: 20 });
    expect(pathBox(shape)).toBe(box);
  });

  it("gives the box that was set, also when it is null", () => {
    const [shape, none] = [square(2), square(3)];
    const box = { x: 1, y: 2, width: 3, height: 4 };
    setPathBox(shape, box);
    setPathBox(none, null);
    expect(pathBox(shape)).toBe(box);
    expect(pathBox(none)).toBeNull();
  });
});

describe("passPathBox", () => {
  it("gives a shape with the same path the box of the shape before it", () => {
    const before = square(4);
    const moved: PathShape = { ...before, transform: [1, 0, 0, 1, 5, 5] };
    const box = pathBox(before);
    passPathBox(before, moved);
    expect(pathBox(moved)).toBe(box);
  });

  it("does not when the path is another", () => {
    const before = square(5);
    pathBox(before);
    const other = square(6);
    passPathBox(before, other);
    expect(pathBox(other)).toEqual({ x: 6, y: 0, width: 10, height: 20 });
  });
});
