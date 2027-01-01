import { describe, expect, it } from "vitest";
import { glitch } from "./glitch.ts";

const SIZE = { height: 100, heightAtRest: 100 };

describe("a glitch", () => {
  it("breaks the picture up at most 3 times in a second, also at its highest speed", () => {
    const { frames, seconds } = glitch({ type: "glitch", speed: 3 }, SIZE);
    const starts = frames.flatMap(({ from, stages }, i) =>
      stages && !frames[i - 1]?.stages ? [from] : [],
    );
    for (const start of starts) {
      const inOneSecond = [0, 1, 2].flatMap((round) =>
        starts.filter((one) => {
          const at = one + round * seconds;
          return at >= start && at < start + 1 - 1e-9;
        }),
      );
      expect(inOneSecond.length).toBeLessThanOrEqual(3);
    }
    expect(frames[0]?.stages).toBeUndefined();
  });

  it("is the same each time, and goes no farther than it is told to", () => {
    const shown = glitch({ type: "glitch", amount: 20 }, SIZE);
    expect(glitch({ type: "glitch", amount: 20 }, SIZE)).toEqual(shown);
    for (const { stages = [] } of shown.frames) {
      const most = stages.map((stage) =>
        "copies" in stage ? Math.max(...stage.copies.map(({ dx }) => Math.abs(dx))) : 0,
      );
      expect(most.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(25);
    }
  });

  it.each([1, 20, 100, 9000])(
    "has bands that fill a height of %s, each below the other",
    (height) => {
      const { frames } = glitch({ type: "glitch" }, { height, heightAtRest: 10 });
      const last = frames.find(({ stages }) => stages)?.stages?.at(-1);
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
