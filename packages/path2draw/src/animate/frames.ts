import { formatNumber } from "../core/commands.ts";
import type { ShapeMotion } from "../core/types.ts";
import { type Attributes, element } from "../svg/markup.ts";
import { backwards, inOneCycle, oneRound, type Stop } from "./cycle.ts";
import { LINEAR } from "./easing.ts";
import { roundOf } from "./motion.ts";

/**
 * What a motion changes: an attribute, or one part of the `transform`. Its stops are at an even pace,
 * and of a motion that has a `to`, they are how the shape appears.
 */
export type Change = { readonly stops: readonly Stop[] } & (
  | { readonly attribute: "opacity" | "stroke-dashoffset"; readonly transform?: undefined }
  | {
      readonly attribute:
        | "d"
        | "fill"
        | "fill-opacity"
        | "stroke"
        | "stroke-opacity"
        | "stroke-width";
      readonly transform?: undefined;
      /** The text of the attribute for the numbers of a stop */
      readonly write: (numbers: readonly number[]) => string;
    }
  | {
      readonly transform: "translate" | "rotate" | "scale";
      /** Goes on from the transform of the animation before it, and does not replace it */
      readonly adds?: boolean;
    }
);

const n = (value: number): string => formatNumber(value, 6);
const seconds = (value: number): string => `${n(value)}s`;
const numbersOf = ({ value }: Stop): string => value.map(n).join(" ");

function thereAndBack(stops: readonly Stop[]): Stop[] {
  const half = (all: readonly Stop[], from: number) =>
    all.map((stop) => ({ ...stop, at: from + stop.at / 2 }));
  return [...half(stops.slice(0, -1), 0), ...half(backwards(stops), 0.5)];
}

const EVEN = LINEAR.join(" ");

/**
 * The elements that animate the element they are in. With `cycle`, the seconds of the whole drawing,
 * everything starts again at its end.
 */
export function animationsOf(change: Change, motion: ShapeMotion, cycle: number): Element[] {
  const { delay = 0, repeat = "once" } = motion;
  const round = oneRound(change.stops, motion);
  const again = cycle ? inOneCycle(round, motion, cycle) : undefined;
  const turnsBack = !again && repeat === "alternate";
  const stops = again ?? (turnsBack ? thereAndBack(round) : round);
  const isEndless = !!again || repeat !== "once";
  const splines = stops.slice(0, -1).map(({ curve }) => (curve ?? LINEAR).map(n).join(" "));
  const eased = splines.some((spline) => spline !== EVEN);
  const textOf = (stop: Stop) => ("write" in change ? change.write(stop.value) : numbersOf(stop));
  const timing: Attributes = {
    values: stops.map(textOf).join(";"),
    keyTimes: stops.map(({ at }) => formatNumber(at, 8)).join(";"),
    calcMode: eased ? "spline" : undefined,
    keySplines: eased ? splines.join(";") : undefined,
    begin: again || !delay ? undefined : seconds(delay),
    dur: seconds(again ? cycle : roundOf(motion) * (turnsBack ? 2 : 1)),
    repeatCount: isEndless ? "indefinite" : undefined,
    fill: isEndless ? undefined : "freeze",
  };
  if (change.transform) {
    return [
      element("animateTransform", {
        attributeName: "transform",
        type: change.transform,
        additive: change.adds ? "sum" : undefined,
        ...timing,
      }),
    ];
  }
  const { attribute: attributeName } = change;
  const animation = element("animate", { attributeName, ...timing });
  const atRest = change.stops.at(-1)?.value;
  const [first] = stops;
  if (!timing.begin || !first || first.value.every((value, i) => value === atRest?.[i])) {
    return [animation];
  }
  // How it looks during the delay: the animation, which begins later, goes before it
  return [element("set", { attributeName, to: textOf(first) }), animation];
}
