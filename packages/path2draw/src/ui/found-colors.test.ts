import { describe, expect, it } from "vitest";
import { carryOverToNearest } from "./found-colors.ts";

describe("carryOverToNearest", () => {
  const changed = new Map([["#204060", "#ff0000"]]);

  it.each([
    ["the same color", ["#204060"], "#204060"],
    ["a color 8 away in each channel", ["#284868"], "#284868"],
    ["the nearest of two", ["#284868", "#214161"], "#214161"],
  ])("gives the change to %s", (_, found, expected) => {
    expect([...carryOverToNearest(changed, found)]).toEqual([[expected, "#ff0000"]]);
  });

  it.each([
    ["a color 9 away in one channel", ["#204069"]],
    ["no color", []],
  ])("drops the change for %s", (_, found) => {
    expect(carryOverToNearest(changed, found).size).toBe(0);
  });
});
