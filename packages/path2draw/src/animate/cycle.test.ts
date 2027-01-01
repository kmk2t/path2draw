import { describe, expect, it } from "vitest";
import { inOneCycle, oneRound, type Stop } from "./cycle.ts";
// colocation-ignore: the curves the stops have
import { ease, LINEAR } from "./easing.ts";
// colocation-ignore: the cycle has to be where the canvas is, which is drawn from this progress
import { presenceAt } from "./motion.ts";

type Motion = Parameters<typeof inOneCycle>[1];

/** What the browser shows for a number of the stops, at a part (0 to 1) of the cycle. */
function shownAt(stops: readonly Stop[], part: number): number {
  const next = stops.findIndex(({ at }) => at > part);
  if (next < 0) return stops.at(-1)?.value[0] as number;
  const [from, to] = [stops[next - 1] as Stop, stops[next] as Stop];
  const eased = ease(from.curve ?? LINEAR, (part - from.at) / (to.at - from.at));
  const [start, end] = [from.value[0] as number, to.value[0] as number];
  return start + (end - start) * eased;
}

const FROM_0_TO_100: Stop[] = [
  { at: 0, value: [0] },
  { at: 1, value: [100] },
];
const motionWith = (rest: object): Motion => ({ type: "blink", duration: 0.8, ...rest }) as Motion;

describe("inOneCycle", () => {
  const cases = (["linear", "ease-in", "ease-out", "ease-in-out"] as const).flatMap((easing) =>
    (["in", "out", "in-out"] as const).flatMap((to) =>
      (["once", "loop", "alternate"] as const).flatMap((repeat) =>
        [0, 0.3].map((delay) => ({ type: "draw" as const, easing, to, repeat, delay })),
      ),
    ),
  );

  // As the pen has them: more than two stops, which the easing reaches at times of its own
  const IN_STEPS: Stop[] = [
    { at: 0, value: [0] },
    { at: 0.3, value: [30] },
    { at: 1, value: [100] },
  ];

  it.each(cases)("is where the canvas is: $to $repeat after $delay s, $easing", (each) => {
    const motion: Motion = { ...each, duration: 0.8, stay: 0.4 };
    const CYCLE = 2.9;
    const stops = inOneCycle(oneRound(IN_STEPS, motion), motion, CYCLE) ?? [];
    for (let seconds = 0.013; seconds < CYCLE; seconds += 0.041) {
      const shown = shownAt(stops, seconds / CYCLE);
      expect(shown, `${seconds} s`).toBeCloseTo(100 * presenceAt(motion, seconds), 2);
    }
    expect([stops[0]?.at, stops.at(-1)?.at]).toEqual([0, 1]);
  });

  it("has one stop, not two, between the ways of a shape that does not stay", () => {
    const motion: Motion = { type: "fade", to: "in-out", stay: 0, duration: 1 };
    expect(oneRound(FROM_0_TO_100, motion).map(({ at, value }) => [at, ...value])).toEqual([
      [0, 0],
      [0.5, 100],
      [1, 0],
    ]);
  });

  it("cuts a round between two of its stops", () => {
    const blink = [
      { at: 0, value: [1] },
      { at: 0.5, value: [0] },
      { at: 1, value: [1] },
    ];
    const motion = motionWith({ duration: 1, repeat: "loop" });
    expect(inOneCycle(blink, motion, 1.25)).toMatchObject([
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
    const cut = inOneCycle(stops, motionWith({ duration: 2, repeat: "loop" }), 1);
    expect(cut?.at(-1)).toMatchObject({ at: 1, value: [1, 3, 1] });
  });

  it("rests at the start while the delay is longer than the cycle", () => {
    const motion = motionWith({ delay: 9, repeat: "loop" });
    expect(inOneCycle(FROM_0_TO_100, motion, 2)).toEqual([
      { at: 0, value: [0] },
      { at: 1, value: [0] },
    ]);
  });

  it("does not write out a motion of very many rounds", () => {
    const motion = motionWith({ duration: 0.01, repeat: "loop" });
    expect(inOneCycle(FROM_0_TO_100, motion, 9)).toBe(undefined);
  });
});
