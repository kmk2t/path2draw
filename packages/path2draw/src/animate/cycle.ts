import type { ShapeMotion } from "../core/types.ts";
import { easingUntil } from "./motion.ts";

export interface Stop {
  /** The part (0 to 1) of the round, or of the cycle */
  readonly at: number;
  readonly value: readonly number[];
  /** The `keySplines` from here to the next stop, where it is not that of the whole motion */
  readonly spline?: string | undefined;
}

const MOST_ROUNDS = 200;

export const backwards = (stops: readonly Stop[]): Stop[] =>
  stops.map(({ at, value }) => ({ at: 1 - at, value })).reverse();

const isSame = (a: readonly number[], b: readonly number[]): boolean =>
  a.every((value, i) => value === b[i]);

/**
 * The stops of a motion for one cycle of the whole drawing, in seconds: its delay, its rounds,
 * and its end until the others have ended. A round that the end of the cycle cuts off stops where it is
 * then, as on the canvas. `undefined` for a motion of so many rounds that they are not worth
 * writing out: it goes on by itself.
 */
export function inOneCycle(
  there: readonly Stop[],
  { duration, delay = 0, repeat = "once" }: ShapeMotion,
  cycle: number,
  easing: "ease-in-out" | "linear",
): Stop[] | undefined {
  if (repeat !== "once" && (cycle - delay) / duration > MOST_ROUNDS) return undefined;
  const back = backwards(there);
  /** With `at` in seconds */
  const stops: Stop[] = [{ at: 0, value: there[0]?.value ?? [] }];
  for (let round = 0; round === 0 || repeat !== "once"; round++) {
    const start = delay + round * duration;
    if (start >= cycle) break;
    const steps = repeat === "alternate" && round % 2 ? back : there;
    for (const [i, { at, value }] of steps.entries()) {
      const seconds = start + at * duration;
      const before = steps[i - 1];
      if (seconds <= cycle || !before) {
        stops.push({ at: seconds, value });
        continue;
      }
      const from = start + before.at * duration;
      if (from >= cycle) break;
      const share = (cycle - from) / (seconds - from);
      const { reached, spline } =
        easing === "linear" ? { reached: share, spline: undefined } : easingUntil(share);
      stops.pop();
      stops.push({ at: from, value: before.value, spline });
      const cut = before.value.map((v, j) => v + ((value[j] as number) - v) * reached);
      stops.push({ at: cycle, value: cut });
      break;
    }
  }
  stops.push({ at: cycle, value: stops.at(-1)?.value ?? [] });

  const A_JUMP = 0.000001;
  let last = -1;
  const inCycle: Stop[] = [];
  for (const [i, { at, value, spline }] of stops.entries()) {
    const next = stops[i + 1];
    const part = Math.min(1, at / cycle);
    // The same place twice: once is enough for the same look, and a jump needs a place of its own
    if (next && next.at === at && isSame(next.value, value)) continue;
    const place = part <= last ? last + A_JUMP : part;
    if (place > 1) break;
    inCycle.push({ at: place, value, spline });
    last = place;
  }
  return inCycle;
}
