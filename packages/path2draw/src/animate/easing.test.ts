import { describe, expect, it } from "vitest";
import { curveOf, ease, LINEAR, mirrored, pieceOf, timeOf } from "./easing.ts";

const of = (easing: "linear" | "ease-in" | "ease-out" | "ease-in-out") =>
  curveOf({ type: "blink", duration: 1, easing });
const names = ["linear", "ease-in", "ease-out", "ease-in-out"] as const;

describe("the easing of a motion", () => {
  it("is ease-in-out when left out, and an even pace for what the pen draws", () => {
    expect(curveOf({ type: "blink", duration: 1 })).toEqual([0.42, 0, 0.58, 1]);
    expect(curveOf({ type: "draw", duration: 1 })).toEqual(LINEAR);
    expect(curveOf({ type: "draw", duration: 1, easing: "ease-in" })).toEqual([0.42, 0, 1, 1]);
  });

  it("starts slowly, ends slowly, or both", () => {
    // What browsers give for the keywords of CSS
    expect(ease(of("linear"), 0.25)).toBe(0.25);
    expect(ease(of("ease-in"), 0.25)).toBeCloseTo(0.0935, 3);
    expect(ease(of("ease-out"), 0.25)).toBeCloseTo(0.3781, 3);
    expect(ease(of("ease-in-out"), 0.25)).toBeCloseTo(0.1292, 3);
  });

  it.each(names)("has a time for each place, a mirror and pieces: %s", (name) => {
    const curve = of(name);
    expect([ease(curve, 0), ease(curve, 1)]).toEqual([0, 1]);
    const [from, to] = [0.2, 0.7];
    const [start, end] = [ease(curve, from), ease(curve, to)];
    for (const x of [0.01, 0.3, 0.5, 0.99]) {
      expect(timeOf(curve, ease(curve, x))).toBeCloseTo(x, 6);
      expect(ease(mirrored(curve), x)).toBeCloseTo(1 - ease(curve, 1 - x), 6);
      const inPiece = start + (end - start) * ease(pieceOf(curve, from, to), x);
      expect(inPiece).toBeCloseTo(ease(curve, from + (to - from) * x), 6);
    }
  });
});
