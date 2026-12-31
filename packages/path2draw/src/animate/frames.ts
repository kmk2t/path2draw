import { formatNumber } from "../core/commands.ts";
import { type Attributes, element, type Markup } from "../core/markup.ts";
import type { ShapeMotion } from "../core/types.ts";
import { inOneCycle, type Stop } from "./cycle.ts";

/** What a motion changes: an attribute, or one part of the `transform`. */
export type Change = { readonly stops: readonly Stop[] } & (
  | { readonly attribute: "opacity" | "stroke-dashoffset"; readonly transform?: undefined }
  | {
      readonly transform: "translate" | "rotate" | "scale";
      /** Goes on from the transform of the animation before it, and does not replace it */
      readonly adds?: boolean;
    }
);

const EASE_IN_OUT = "0.42 0 0.58 1";
const n = (value: number): string => formatNumber(value, 6);
const seconds = (value: number): string => `${n(value)}s`;
const numbersOf = ({ value }: Stop): string => value.map(n).join(" ");

function thereAndBack(stops: readonly Stop[]): Stop[] {
  const there = stops.map(({ at, value }) => ({ at: at / 2, value }));
  const back = there.slice(0, -1).map(({ at, value }) => ({ at: 1 - at, value }));
  return [...there, ...back.reverse()];
}

/**
 * The elements that animate the element they are in. With `cycle`, the seconds of the whole drawing,
 * everything starts again at its end.
 */
export function animationsOf(
  change: Change,
  motion: ShapeMotion,
  cycle: number,
  easing: "ease-in-out" | "linear" = "ease-in-out",
): Markup[] {
  const { duration, delay = 0, repeat = "once" } = motion;
  const again = cycle ? inOneCycle(change.stops, motion, cycle, easing) : undefined;
  const turnsBack = !again && repeat === "alternate";
  const stops = again ?? (turnsBack ? thereAndBack(change.stops) : change.stops);
  const isEndless = !!again || repeat !== "once";
  const eased = easing !== "linear";
  const timing: Attributes = {
    values: stops.map(numbersOf).join(";"),
    keyTimes: stops.map(({ at }) => formatNumber(at, 8)).join(";"),
    calcMode: eased ? "spline" : undefined,
    keySplines: eased
      ? stops
          .slice(0, -1)
          .map(({ spline }) => spline ?? EASE_IN_OUT)
          .join(";")
      : undefined,
    begin: again || !delay ? undefined : seconds(delay),
    dur: seconds(again ? cycle : duration * (turnsBack ? 2 : 1)),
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
  const atRest = attributeName === "opacity" ? 1 : 0;
  const [first] = stops;
  if (!timing.begin || !first || first.value[0] === atRest) return [animation];
  // How it looks during the delay: the animation, which begins later, goes before it
  return [element("set", { attributeName, to: numbersOf(first) }), animation];
}
