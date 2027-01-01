import type { ShapeMotion } from "../core/types.ts";

/** A `cubic-bezier()` of CSS, and the `keySplines` of one segment of an SVG animation. */
export type Curve = readonly [x1: number, y1: number, x2: number, y2: number];

export const LINEAR: Curve = [0, 0, 1, 1];

const CURVES: Readonly<Record<NonNullable<ShapeMotion["easing"]>, Curve>> = {
  linear: LINEAR,
  "ease-in": [0.42, 0, 1, 1],
  "ease-out": [0, 0, 0.58, 1],
  "ease-in-out": [0.42, 0, 0.58, 1],
};

export const curveOf = ({ type, easing }: ShapeMotion): Curve =>
  CURVES[easing ?? (type === "draw" ? "linear" : "ease-in-out")];

const isLinear = ([x1, y1, x2, y2]: Curve): boolean => x1 === y1 && x2 === y2;

const heightAt = (a: number, b: number, t: number): number =>
  3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;

/** The `t` at which a coordinate of the curve, which only grows, is `goal`. */
function placeOf(a: number, b: number, goal: number): number {
  if (goal <= 0) return 0;
  if (goal >= 1) return 1;
  const HALVINGS = 45;
  let [low, high] = [0, 1];
  for (let i = 0; i < HALVINGS; i++) {
    const middle = (low + high) / 2;
    if (heightAt(a, b, middle) < goal) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** How far (0 to 1) the curve comes in a part (0 to 1) of its time. */
export function ease(curve: Curve, time: number): number {
  if (isLinear(curve)) return time;
  const [x1, y1, x2, y2] = curve;
  return heightAt(y1, y2, placeOf(x1, x2, time));
}

/** The time at which the curve has come so far: the opposite of `ease`. */
export function timeOf(curve: Curve, reached: number): number {
  if (isLinear(curve)) return reached;
  const [x1, y1, x2, y2] = curve;
  return heightAt(x1, x2, placeOf(y1, y2, reached));
}

/** The part of the curve between two times, as a curve of its own. */
export function pieceOf(curve: Curve, from: number, to: number): Curve {
  if (isLinear(curve) || to <= from) return LINEAR;
  const [x1, y1, x2, y2] = curve;
  const [s, t] = [placeOf(x1, x2, from), placeOf(x1, x2, to)];
  const handles = (a: number, b: number): [number, number] => {
    const at = (u: number, v: number, w: number) =>
      a * (u * (1 - v) * (1 - w) + v * (1 - u) * (1 - w) + w * (1 - u) * (1 - v)) +
      b * (u * v * (1 - w) + u * w * (1 - v) + v * w * (1 - u)) +
      u * v * w;
    const [start, end] = [at(s, s, s), at(t, t, t)];
    const share = (value: number) =>
      end > start ? Math.min(1, Math.max(0, (value - start) / (end - start))) : 0;
    return [share(at(s, s, t)), share(at(s, t, t))];
  };
  const [[fromX, toX], [fromY, toY]] = [handles(x1, x2), handles(y1, y2)];
  return [fromX, fromY, toX, toY];
}

/** The curve when its time goes backwards. */
export const mirrored = ([x1, y1, x2, y2]: Curve): Curve => [1 - x2, 1 - y2, 1 - x1, 1 - y1];
