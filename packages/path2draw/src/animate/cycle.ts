import { formatNumber } from "../core/commands.ts";
import type { ShapeMotion } from "../core/types.ts";
import { easingUntil } from "./motion.ts";

interface Stop {
  /** Seconds in the cycle, or the part (0 to 1) of a round */
  readonly at: number;
  readonly css: string;
  readonly easing?: string;
}

const MOST_ROUNDS = 200;

function stopsOf(frames: string): Stop[] {
  const NAMES: Readonly<Record<string, number>> = { from: 0, to: 100 };
  return [...frames.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .flatMap(([, places = "", css = ""]) =>
      places
        .split(",")
        .map((place) => ({ at: (NAMES[place] ?? Number.parseFloat(place)) / 100, css })),
    )
    .sort((a, b) => a.at - b.at);
}

function between(from: string, to: string, share: number): string {
  const NUMBERS = /-?\d+(?:\.\d+)?/g;
  const ends = to.match(NUMBERS) ?? [];
  let i = 0;
  return from.replace(NUMBERS, (start) =>
    formatNumber(Number(start) + (Number(ends[i++]) - Number(start)) * share, 6),
  );
}

/**
 * The keyframes of a motion for one cycle of the whole drawing, in seconds: its delay, its rounds,
 * and its end until the others have ended. A round that the end of the cycle cuts off stops where it is
 * then, as on the canvas. `undefined` for a motion of so many rounds that they are not worth
 * writing out: it goes on by itself.
 */
export function inOneCycle(
  frames: string,
  { duration, delay = 0, repeat = "once" }: ShapeMotion,
  cycle: number,
  easing: "ease-in-out" | "linear",
): string | undefined {
  if (repeat !== "once" && (cycle - delay) / duration > MOST_ROUNDS) return undefined;
  const there = stopsOf(frames);
  const back = there.map(({ at, css }) => ({ at: 1 - at, css })).reverse();
  const stops: Stop[] = [{ at: 0, css: there[0]?.css ?? "" }];
  for (let round = 0; round === 0 || repeat !== "once"; round++) {
    const start = delay + round * duration;
    if (start >= cycle) break;
    const steps = repeat === "alternate" && round % 2 ? back : there;
    for (const [i, { at, css }] of steps.entries()) {
      const seconds = start + at * duration;
      const before = steps[i - 1];
      if (seconds <= cycle || !before) {
        stops.push({ at: seconds, css });
        continue;
      }
      const from = start + before.at * duration;
      if (from >= cycle) break;
      const share = (cycle - from) / (seconds - from);
      const eased = easing === "linear" ? { reached: share, css: easing } : easingUntil(share);
      stops.pop();
      stops.push({ at: from, css: before.css, easing: eased.css });
      stops.push({ at: cycle, css: between(before.css, css, eased.reached) });
      break;
    }
  }
  stops.push({ at: cycle, css: stops.at(-1)?.css ?? "" });

  const A_JUMP = 0.0001;
  let last = -1;
  let text = "";
  for (const [i, { at, css, easing: own }] of stops.entries()) {
    const next = stops[i + 1];
    const percent = Math.min(100, (at / cycle) * 100);
    // The same place twice: once is enough for the same look, and a jump needs a place of its own
    if (next && next.css === css && next.at === at) continue;
    const place = percent <= last ? last + A_JUMP : percent;
    if (place > 100) break;
    text += `${formatNumber(place, 6)}%{${css}${own ? `;animation-timing-function:${own}` : ""}}`;
    last = place;
  }
  return text;
}
