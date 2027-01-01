import type { ShapeFilter } from "../core/types.ts";
import type { Kind, Moment } from "../filter/stages.ts";
import type { Part } from "../filter/svg.ts";
import { asFade, presenceAt, roundOf } from "./motion.ts";

const FRAMES_IN_A_SECOND = 12;
/** The frames after which a filter that is always as strong looks the same again. */
const FRAMES_OF_A_PATTERN = 24;
/** A time that is meant to be the start of a frame can be a little before it */
const A_LITTLE = 1e-6;

/** When a filter starts, and how long one round of it takes, there and back when it alternates. */
function timesOf(filter: ShapeFilter) {
  const { delay = 0, repeat = "once" } = filter;
  const round = roundOf(asFade(filter)) * (repeat === "alternate" ? 2 : 1);
  return { delay, round, repeats: repeat !== "once" };
}

/** From when the clock of the filter runs at a time, and for how long. */
function clockOf(filter: ShapeFilter, seconds: number): { start: number; lasts: number } {
  const { delay, round, repeats } = timesOf(filter);
  if (!filter.to) return { start: delay, lasts: repeats ? Number.POSITIVE_INFINITY : round };
  if (!repeats) return { start: 0, lasts: delay + round };
  if (seconds < delay) return { start: 0, lasts: delay };
  return { start: delay + Math.floor((seconds - delay) / round) * round, lasts: round };
}

/**
 * How the filter is at a time, `undefined` when it does nothing. With `cycle`, the seconds of the whole
 * drawing, everything starts again at its end.
 */
export function momentAt(filter: ShapeFilter, seconds: number, cycle: number): Moment | undefined {
  const time = (cycle ? seconds % cycle : seconds) + A_LITTLE;
  const { delay, round, repeats } = timesOf(filter);
  const { to } = filter;
  if (!to && time < delay) return undefined;
  const isOver = !repeats && time >= delay + round;
  if (isOver && (!to || to === "in")) return undefined;
  if (isOver && !cycle) return { strength: 1 };
  const { start, lasts } = isOver
    ? { start: delay + round, lasts: Number.POSITIVE_INFINITY }
    : clockOf(filter, time);
  const frame = Math.floor((time - start) * FRAMES_IN_A_SECOND);
  const at = start + frame / FRAMES_IN_A_SECOND + A_LITTLE;
  const strength = to ? 1 - presenceAt(asFade(filter), at) : 1;
  const frames = Math.min(lasts, cycle ? cycle - start : lasts) * FRAMES_IN_A_SECOND;
  return strength > 0 ? { strength, clock: { frame, frames } } : undefined;
}

/** The times up to `end` at which the clock starts or the filter ends, in their order. */
function startsOfTheClock(filter: ShapeFilter, end: number): number[] {
  const { delay, round, repeats } = timesOf(filter);
  if (!repeats) return filter.to ? [delay + round] : [delay, delay + round];
  if (!filter.to) return [delay];
  const rounds = Math.max(0, Math.ceil((end - delay) / round));
  return Array.from({ length: rounds }, (_, k) => delay + k * round);
}

/** The same as `momentAt` for an SVG: each part is one animation, with all frames of its time. */
export function partsOf(filter: ShapeFilter, stagesAt: Kind, cycle: number): Part[] {
  const { delay, round, repeats } = timesOf(filter);
  const stagesOf = (time: number) => {
    const moment = momentAt(filter, time, cycle);
    return moment && stagesAt(moment);
  };
  const part = (begin: number, seconds: number, again: boolean): Part => {
    const end = begin + seconds;
    const frames: Part["frames"][number][] = [];
    const starts = [begin, ...startsOfTheClock(filter, end).filter((at) => at > begin && at < end)];
    starts.forEach((start, i) => {
      const next = Math.min(starts[i + 1] ?? end, end);
      for (let k = 0; start + k / FRAMES_IN_A_SECOND < next - A_LITTLE; k++) {
        const from = start + k / FRAMES_IN_A_SECOND;
        frames.push({ from: from - begin, stages: stagesOf(from) });
      }
    });
    return { begin, seconds, repeats: again, frames };
  };
  const made: Part[] = [];
  if (cycle) made.push(part(0, cycle, true));
  else if (repeats) {
    if (delay) made.push(part(0, delay, false));
    made.push(part(delay, filter.to ? round : FRAMES_OF_A_PATTERN / FRAMES_IN_A_SECOND, true));
  } else {
    made.push(part(0, delay + round, false));
    made.push({ begin: delay + round, frames: [{ from: 0, stages: stagesOf(delay + round) }] });
  }
  return made.filter(({ frames }) => frames.some(({ stages }) => stages));
}
