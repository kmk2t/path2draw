import { describe, expect, it } from "vitest";
import { inOneCycle, type Stop } from "./cycle.ts";
// colocation-ignore: the cycle has to be where the canvas is, which is drawn from this progress
import { easeInOut, progressAt } from "./motion.ts";

type Motion = Parameters<typeof inOneCycle>[1];

/** What the browser shows for a number of the stops, at a part (0 to 1) of the cycle. */
function shownAt(stops: readonly Stop[], part: number, easing: "ease-in-out" | "linear"): number {
  const next = stops.findIndex(({ at }) => at > part);
  if (next < 0) return stops.at(-1)?.value[0] as number;
  const [from, to] = [stops[next - 1] as Stop, stops[next] as Stop];
  const eased = curve(from.spline ?? easing, (part - from.at) / (to.at - from.at));
  const [start, end] = [from.value[0] as number, to.value[0] as number];
  return start + (end - start) * eased;
}

function curve(easing: string, x: number): number {
  if (easing === "linear") return x;
  if (easing === "ease-in-out") return easeInOut(x);
  const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = (easing.match(/[\d.]+/g) ?? []).map(Number);
  const at = (a: number, b: number, t: number) =>
    3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  let [low, high] = [0, 1];
  for (let i = 0; i < 50; i++) {
    const t = (low + high) / 2;
    if (at(x1, x2, t) < x) low = t;
    else high = t;
  }
  return at(y1, y2, low);
}

const FROM_0_TO_100: Stop[] = [
  { at: 0, value: [0] },
  { at: 1, value: [100] },
];
const motionWith = (rest: object): Motion => ({ type: "blink", duration: 0.8, ...rest }) as Motion;

describe("inOneCycle", () => {
  const cases = (["ease-in-out", "linear"] as const).flatMap((easing) =>
    (["once", "loop", "alternate"] as const).flatMap((repeat) =>
      [0, 0.3].map((delay) => ({ easing, repeat, delay })),
    ),
  );

  it.each(cases)("is where the canvas is: $repeat after $delay s, $easing", (each) => {
    const motion = motionWith(each);
    const CYCLE = 2.5;
    const stops = inOneCycle(FROM_0_TO_100, motion, CYCLE, each.easing) ?? [];
    for (let seconds = 0.013; seconds < CYCLE; seconds += 0.041) {
      const progress = progressAt(motion, seconds);
      const eased = each.easing === "linear" ? progress : easeInOut(progress);
      const shown = shownAt(stops, seconds / CYCLE, each.easing);
      expect(shown, `${seconds} s`).toBeCloseTo(100 * eased, 2);
    }
    expect([stops[0]?.at, stops.at(-1)?.at]).toEqual([0, 1]);
  });

  it("cuts a round between two of its stops", () => {
    const blink = [
      { at: 0, value: [1] },
      { at: 0.5, value: [0] },
      { at: 1, value: [1] },
    ];
    const motion = motionWith({ duration: 1, repeat: "loop" });
    expect(inOneCycle(blink, motion, 1.25, "linear")).toEqual([
      { at: 0, value: [1] },
      { at: 0.4, value: [0] },
      { at: 0.8, value: [1] },
      { at: 1, value: [0.5] },
    ]);
  });

  it("changes every number of the look where a round is cut", () => {
    const stops = [
      { at: 0, value: [1, 2, -3] },
      { at: 1, value: [1, 4, 5] },
    ];
    const cut = inOneCycle(stops, motionWith({ duration: 2, repeat: "loop" }), 1, "linear");
    expect(cut?.at(-1)).toEqual({ at: 1, value: [1, 3, 1] });
  });

  it("rests at the start while the delay is longer than the cycle", () => {
    const motion = motionWith({ delay: 9, repeat: "loop" });
    expect(inOneCycle(FROM_0_TO_100, motion, 2, "linear")).toEqual([
      { at: 0, value: [0] },
      { at: 1, value: [0] },
    ]);
  });

  it("does not write out a motion of very many rounds", () => {
    const motion = motionWith({ duration: 0.01, repeat: "loop" });
    expect(inOneCycle(FROM_0_TO_100, motion, 9, "linear")).toBe(undefined);
  });
});
