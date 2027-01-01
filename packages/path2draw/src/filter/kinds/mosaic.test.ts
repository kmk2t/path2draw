import { expect, it } from "vitest";
import { mosaic, squaresOf } from "./mosaic.ts";

it("has squares of odd widths, each about half of the one before", () => {
  expect(squaresOf({ type: "mosaic", duration: 1 })).toEqual([33, 17, 9, 5, 3]);
  expect(squaresOf({ type: "mosaic", duration: 1, size: 3 })).toEqual([3]);
  expect(squaresOf({ type: "mosaic", duration: 1, size: 20.5 })).toEqual([21, 11, 5, 3]);
});

it("keeps the first squares for the delay, and gives each of the others the same time", () => {
  const { frames, ...rest } = mosaic({ type: "mosaic", size: 9, duration: 3, delay: 1 });
  expect(rest).toEqual({ seconds: 4, repeats: false });
  expect(frames).toEqual([
    { from: 0, stages: [{ blocks: 9 }] },
    { from: 2, stages: [{ blocks: 5 }] },
    { from: 3, stages: [{ blocks: 3 }] },
  ]);
});
