import { describe, expect, it } from "vitest";
import { glitch } from "./glitch.ts";

const shownAt = (amount: number, height: number, strength = 1) =>
  Array.from({ length: 24 }, (_, frame) =>
    glitch(amount, height, 100)({ strength, clock: { frame, frames: 24 } }),
  );

describe("a glitch", () => {
  it("is the same each time, whole in between, and goes no farther than it is told to", () => {
    const shown = shownAt(20, 100);
    expect(shownAt(20, 100)).toEqual(shown);
    expect(shown[0]).toBeUndefined();
    for (const [strength, farthest] of [
      [1, 25],
      [0.5, 12.6],
    ] as const) {
      for (const stages of shownAt(20, 100, strength)) {
        const most = (stages ?? []).map((stage) =>
          "copies" in stage ? Math.max(...stage.copies.map(({ dx }) => Math.abs(dx))) : 0,
        );
        expect(most.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(farthest);
      }
    }
  });

  it("is broken up where it stands still", () => {
    expect(glitch(20, 100, 100)({ strength: 1 })).toHaveLength(2);
  });

  it.each([1, 20, 31, 100, 9000])(
    "has bands that fill a height of %s, each below the other",
    (height) => {
      const last = glitch(12, height, 10)({ strength: 1 })?.at(-1);
      const bands = last && "copies" in last ? last.copies.map(({ band }) => band) : [];
      let bottom = 0;
      for (const [top = -1, high = 0] of bands.map((band) => band ?? [])) {
        expect(top).toBeCloseTo(bottom);
        expect(high).toBeGreaterThan(0);
        bottom = top + high;
      }
      expect(bottom).toBeCloseTo(height);
      expect(bands.length).toBeLessThanOrEqual(61);
    },
  );
});
