import { describe, expect, it } from "vitest";
import { inOneCycle } from "./cycle.ts";
// colocation-ignore: the cycle has to be where the canvas is, which is drawn from this progress
import { easeInOut, progressAt } from "./motion.ts";

type Motion = Parameters<typeof inOneCycle>[1];

/** What CSS gives for a number in the keyframes, `percent` (0 to 100) into the animation. */
function shownAt(keyframes: string, percent: number, easing: "ease-in-out" | "linear"): number {
  const stops = [
    ...keyframes.matchAll(/([\d.]+)%\{x:(-?[\d.]+)(?:;animation-timing-function:([^}]+))?\}/g),
  ];
  const next = stops.findIndex(([, at]) => Number(at) > percent);
  if (next < 0) return Number(stops.at(-1)?.[2]);
  const [, from, start, own] = stops[next - 1] as unknown as string[];
  const [, to, end] = stops[next] as unknown as string[];
  const x = (percent - Number(from)) / (Number(to) - Number(from));
  const eased = curve(own ?? easing, x);
  return Number(start) + (Number(end) - Number(start)) * eased;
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

const FRAMES = "from{x:0}to{x:100}";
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
    const keyframes = inOneCycle(FRAMES, motion, CYCLE, each.easing) ?? "";
    for (let seconds = 0.013; seconds < CYCLE; seconds += 0.041) {
      const progress = progressAt(motion, seconds);
      const eased = each.easing === "linear" ? progress : easeInOut(progress);
      const shown = shownAt(keyframes, (seconds / CYCLE) * 100, each.easing);
      expect(shown, `${seconds} s`).toBeCloseTo(100 * eased, 2);
    }
    expect(keyframes).toMatch(/^0%\{/);
    expect(keyframes).toMatch(/[^\d.]100%\{[^}]*\}$/);
  });

  it("reads several places in one rule, and cuts a round between them", () => {
    const blink = "0%,100%{x:1}50%{x:0}";
    const keyframes = inOneCycle(
      blink,
      motionWith({ duration: 1, repeat: "loop" }),
      1.25,
      "linear",
    );
    expect(keyframes).toBe("0%{x:1}40%{x:0}80%{x:1;animation-timing-function:linear}100%{x:0.5}");
  });

  it("changes every number of the look where a round is cut", () => {
    const frames = "from{t:a(1px,2px) b(-3turn)}to{t:a(1px,4px) b(5turn)}";
    expect(inOneCycle(frames, motionWith({ duration: 2, repeat: "loop" }), 1, "linear")).toContain(
      "100%{t:a(1px,3px) b(1turn)}",
    );
  });

  it("rests at the start while the delay is longer than the cycle", () => {
    expect(inOneCycle(FRAMES, motionWith({ delay: 9, repeat: "loop" }), 2, "linear")).toBe(
      "0%{x:0}100%{x:0}",
    );
  });

  it("does not write out a motion of very many rounds", () => {
    expect(inOneCycle(FRAMES, motionWith({ duration: 0.01, repeat: "loop" }), 9, "linear")).toBe(
      undefined,
    );
  });
});
