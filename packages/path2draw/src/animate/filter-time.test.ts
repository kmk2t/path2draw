import { describe, expect, it } from "vitest";
// colocation-ignore: the bursts are of the pattern and of the clock together
import { glitch } from "../filter/kinds/glitch.ts";
// colocation-ignore: squares show how strong a filter is
import { mosaic } from "../filter/kinds/mosaic.ts";
import { momentAt, partsOf } from "./filter-time.ts";

type Filter = Parameters<typeof momentAt>[0];
const strengths = (filter: Partial<Filter>, times: number[], cycle = 0) =>
  times.map((time) => {
    const all = { type: "mosaic", duration: 2, delay: 1, easing: "linear", ...filter } as const;
    return Math.round((momentAt(all, time, cycle)?.strength ?? 0) * 1000) / 1000;
  });

describe("how strong a filter is at a time", () => {
  it.each<[string, Partial<Filter>, number[]]>([
    ["without a to: all the time, and not before or after", {}, [0, 1, 1, 1, 0]],
    ["in: the whole amount, and less and less", { to: "in" }, [1, 1, 0.5, 0.25, 0]],
    ["out: more and more, and it stays", { to: "out" }, [0, 0, 0.5, 0.75, 1]],
    ["in-out: back again", { to: "in-out", duration: 0.5 }, [1, 1, 0, 0, 1]],
    ["in, again and again", { to: "in", repeat: "loop" }, [1, 1, 0.5, 0.25, 1]],
    ["in, there and back", { to: "in", repeat: "alternate" }, [1, 1, 0.5, 0.25, 0]],
  ])("%s", (_, filter, wanted) => {
    expect(strengths(filter, [0.5, 1, 2, 2.5, 3])).toEqual(wanted);
  });

  it("starts again with the whole drawing", () => {
    expect(strengths({ to: "in" }, [2, 3.5, 6], 4)).toEqual([0.5, 0, 0.5]);
  });
});

const TIMES = [0.05, 0.13, 0.3, 0.35, 0.5, 0.97, 1.1, 2, 3.3];
const filters = TIMES.flatMap((duration) =>
  ([undefined, "in", "out", "in-out"] as const).flatMap((to) =>
    (["once", "loop", "alternate"] as const).flatMap((repeat) =>
      [0, 0.4].map(
        (delay): Filter => ({
          type: "glitch",
          duration,
          delay,
          repeat,
          stay: 0.2,
          ...(to && { to }),
        }),
      ),
    ),
  ),
);

describe("the parts of an SVG", () => {
  it("show what the canvas shows at each time", () => {
    for (const filter of filters) {
      for (const cycle of [0, 1.37]) {
        for (const kind of [glitch(16, 100, 100), mosaic(32)]) {
          const parts = partsOf(filter, kind, cycle);
          for (let time = 0.011; time < 5; time += 0.0417) {
            const part = parts.findLast(
              ({ begin, seconds = 99, repeats }) =>
                time >= begin && (repeats || time < begin + seconds),
            );
            const inPart = part && (time - part.begin) % (part.seconds ?? 99);
            const shown = part?.frames.findLast(({ from }) => from <= (inPart ?? 0))?.stages;
            const moment = momentAt(filter, time, cycle);
            expect(shown, JSON.stringify([filter, cycle, time])).toEqual(moment && kind(moment));
          }
        }
      }
    }
  });
});

describe("a glitch", () => {
  it("breaks the picture up at most 3 times in any second, however short its rounds are", () => {
    for (const filter of filters) {
      for (const cycle of [0, 0.3, 0.9, 2.05]) {
        const kind = glitch(16, 100, 100);
        const starts: number[] = [];
        let wasWhole = true;
        for (let frame = 0; frame < 1000; frame++) {
          const moment = momentAt(filter, frame / 200, cycle);
          const isWhole = !(moment && kind(moment));
          if (wasWhole && !isWhole) starts.push(frame);
          wasWhole = isWhole;
        }
        for (const start of starts) {
          const inASecond = starts.filter((one) => one >= start && one < start + 198);
          expect(inASecond.length, JSON.stringify([filter, cycle])).toBeLessThanOrEqual(3);
        }
      }
    }
  });
});
