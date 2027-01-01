import type { ShapeMotion } from "../core/types.ts";
import { type Curve, curveOf, ease, LINEAR, mirrored, pieceOf, timeOf } from "./easing.ts";
import { roundOf } from "./motion.ts";

export interface Stop {
  /** The part (0 to 1) of the round, or of the cycle */
  readonly at: number;
  readonly value: readonly number[];
  /** How it goes from here to the next stop; at an even pace when left out */
  readonly curve?: Curve | undefined;
}

const MOST_ROUNDS = 200;

/** The same way from its end to its start. */
export const backwards = (stops: readonly Stop[]): Stop[] =>
  stops
    .map(({ at, value }, i) => {
      const before = stops[i - 1]?.curve;
      return { at: 1 - at, value, curve: before && mirrored(before) };
    })
    .reverse();

const within = (stops: readonly Stop[], from: number, to: number): Stop[] =>
  stops.map((stop) => ({ ...stop, at: from + stop.at * (to - from) }));

/** The stops of a whole motion at an even pace, at the times when its easing reaches them. */
function eased(stops: readonly Stop[], curve: Curve): Stop[] {
  const times = stops.map(({ at }) => timeOf(curve, at));
  return stops.map(({ value }, i) => {
    const [at, next] = [times[i] as number, times[i + 1]];
    return { at, value, curve: next === undefined ? undefined : pieceOf(curve, at, next) };
  });
}

/**
 * One round of a motion, with its easing. `stops` are at an even pace; of a motion that has a
 * `to`, they are how the shape appears.
 */
export function oneRound(stops: readonly Stop[], motion: ShapeMotion): Stop[] {
  const curve = curveOf(motion);
  if (motion.type === "blink") return stops.map((stop) => ({ ...stop, curve }));
  const to = "to" in motion ? motion.to : undefined;
  if (to === "out") return eased(backwards(stops), curve);
  const appears = eased(stops, curve);
  if (to !== "in-out") return appears;
  const way = motion.duration / roundOf(motion);
  const goes = within(eased(backwards(stops), curve), 1 - way, 1);
  return [...within(appears, 0, way), ...(way < 0.5 ? goes : goes.slice(1))];
}

const isSame = (a: readonly number[], b: readonly number[]): boolean =>
  a.every((value, i) => value === b[i]);

/**
 * The stops of a motion, from those of one round, for one cycle of the whole drawing, in seconds: its delay, its rounds,
 * and its end until the others have ended. A round that the end of the cycle cuts off stops where it is
 * then, as on the canvas. `undefined` for a motion of so many rounds that they are not worth
 * writing out: it goes on by itself.
 */
export function inOneCycle(
  there: readonly Stop[],
  motion: ShapeMotion,
  cycle: number,
): Stop[] | undefined {
  const { delay = 0, repeat = "once" } = motion;
  const duration = roundOf(motion);
  if (repeat !== "once" && (cycle - delay) / duration > MOST_ROUNDS) return undefined;
  const back = backwards(there);
  /** With `at` in seconds */
  const stops: Stop[] = [{ at: 0, value: there[0]?.value ?? [] }];
  for (let round = 0; round === 0 || repeat !== "once"; round++) {
    const start = delay + round * duration;
    if (start >= cycle) break;
    const steps = repeat === "alternate" && round % 2 ? back : there;
    for (const [i, { at, value, curve }] of steps.entries()) {
      const seconds = start + at * duration;
      const before = steps[i - 1];
      if (seconds <= cycle || !before) {
        stops.push({ at: seconds, value, curve });
        continue;
      }
      const from = start + before.at * duration;
      if (from >= cycle) break;
      const share = (cycle - from) / (seconds - from);
      const whole = before.curve ?? LINEAR;
      const reached = ease(whole, share);
      stops.pop();
      stops.push({ at: from, value: before.value, curve: pieceOf(whole, 0, share) });
      const cut = before.value.map((v, j) => v + ((value[j] as number) - v) * reached);
      stops.push({ at: cycle, value: cut });
      break;
    }
  }
  stops.push({ at: cycle, value: stops.at(-1)?.value ?? [] });

  const A_JUMP = 0.000001;
  let last = -1;
  const inCycle: Stop[] = [];
  for (const [i, { at, value, curve }] of stops.entries()) {
    const next = stops[i + 1];
    const part = Math.min(1, at / cycle);
    // The same place twice: once is enough for the same look, and a jump needs a place of its own
    if (next && next.at === at && isSame(next.value, value)) continue;
    const place = part <= last ? last + A_JUMP : part;
    if (place > 1) break;
    inCycle.push({ at: place, value, curve });
    last = place;
  }
  return inCycle;
}
