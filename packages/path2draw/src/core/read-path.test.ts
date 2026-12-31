import { describe, expect, it } from "vitest";
import { readPath } from "./read-path.ts";

const square = (x: number): string => `M${x} 0h10v20h-10Z`;

describe("readPath", () => {
  it("gives the box of the curve, the same one when the path is read again", () => {
    const first = readPath(square(1));
    expect(first).toEqual({ error: null, box: { x: 1, y: 0, width: 10, height: 20 } });
    expect(readPath(square(1))).toBe(first);
  });

  it("gives the error with the box of what is before it, and no box without a line", () => {
    expect(readPath("M0 0L5 5 x")).toEqual({
      error: { index: 9, message: expect.any(String) },
      box: { x: 0, y: 0, width: 5, height: 5 },
    });
    expect(readPath("M1 1")).toEqual({ error: null, box: null });
  });

  it("forgets the paths of long ago, and gives the same for them again", () => {
    const first = readPath(square(2));
    const spaces = " ".repeat(1_000_000);
    for (let i = 0; i < 10; i++) readPath(square(100 + i) + spaces);
    expect(readPath(square(2))).not.toBe(first);
    expect(readPath(square(2))).toEqual(first);
  });
});
