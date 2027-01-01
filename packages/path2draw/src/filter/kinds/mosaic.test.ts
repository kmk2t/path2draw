import { expect, it } from "vitest";
import { mosaic, squaresOf } from "./mosaic.ts";

it("has squares of odd widths, each about half of the one before", () => {
  expect(squaresOf(32)).toEqual([33, 17, 9, 5]);
  expect(squaresOf(20.5)).toEqual([21, 11, 5]);
  expect(squaresOf(3)).toEqual([3]);
  expect(squaresOf(1)).toEqual([]);
});

it("has finer squares with less strength, and none without an amount", () => {
  const blocks = [1, 0.6, 0.5, 0.1].map((strength) => mosaic(9)({ strength }));
  expect(blocks).toEqual([9, 9, 5, 5].map((size) => [{ blocks: size }]));
  expect(mosaic(0)({ strength: 1 })).toBeUndefined();
});
