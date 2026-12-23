import type { Bounds } from "../core/bounds.ts";
import { boundsWithEffects, drawnBounds } from "../core/drawn-bounds.ts";
import { imageOf } from "../core/image.ts";
import { IDENTITY, type Matrix } from "../core/matrix.ts";
import { resolveStyle } from "../core/style.ts";
import type { Scene, Shape, ShapeMotion } from "../core/types.ts";
import { shapeGeometry } from "../pointer/internals.ts";

export interface Pose {
  readonly matrix: Matrix;
  readonly opacity: number;
}

export interface Moving {
  readonly motion: ShapeMotion;
  readonly middle: readonly [x: number, y: number];
}

export function movingOf(shape: Shape): Moving | undefined {
  if (shape.type !== "path" || !shape.motion || shape.hidden) return undefined;
  const { fill, stroke } = resolveStyle(shape.style);
  if (!imageOf(shape) && !fill && (shape.text || !stroke)) return undefined;
  const box = shapeGeometry(shape)?.bounds;
  if (!box) return undefined;
  return { motion: shape.motion, middle: [box.x + box.width / 2, box.y + box.height / 2] };
}

export function lengthOf(scene: Pick<Scene, "shapes">): { seconds: number; endless: boolean } {
  let seconds = 0;
  let endless = false;
  for (const shape of Object.values(scene.shapes)) {
    const motion = movingOf(shape)?.motion;
    if (!motion) continue;
    if ((motion.repeat ?? "once") === "once") {
      seconds = Math.max(seconds, (motion.delay ?? 0) + motion.duration);
    } else endless = true;
  }
  return { seconds, endless };
}

export function secondsOfOneRound(shape: Shape | undefined): number {
  const motion = shape && movingOf(shape)?.motion;
  if (!motion) return 0;
  return (motion.delay ?? 0) + motion.duration * (motion.repeat === "alternate" ? 2 : 1);
}

/** `ease-in-out` of CSS: `cubic-bezier(0.42, 0, 0.58, 1)`. */
export function easeInOut(x: number): number {
  let t = x;
  for (let i = 0; i < 8; i++) {
    const left = 1 - t;
    const reached = 1.26 * t * left * left + 1.74 * t * t * left + t * t * t;
    const slope = 1.26 * left * left + 0.96 * t * left + 1.26 * t * t;
    t -= (reached - x) / slope;
  }
  return t * t * (3 - 2 * t);
}

function progressAt({ duration, delay = 0, repeat }: ShapeMotion, seconds: number): number {
  const rounds = Math.max(0, seconds - delay) / duration;
  if (repeat === "loop") return rounds % 1;
  if (repeat === "alternate") return 1 - Math.abs(1 - (rounds % 2));
  return Math.min(1, rounds);
}

const around = ([x, y]: Moving["middle"], [a, b, c, d]: Matrix): Matrix => [
  a,
  b,
  c,
  d,
  x - a * x - c * y,
  y - b * x - d * y,
];

export function poseAt({ motion, middle }: Moving, seconds: number): Pose {
  const progress = progressAt(motion, seconds);
  const eased = easeInOut(progress);
  switch (motion.type) {
    case "move":
      return { matrix: [1, 0, 0, 1, motion.x * eased, motion.y * eased], opacity: 1 };
    case "rotate": {
      const angle = motion.turns * eased * 2 * Math.PI;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      return { matrix: around(middle, [cos, sin, -sin, cos, 0, 0]), opacity: 1 };
    }
    case "scale": {
      const scale = 1 + (motion.scale - 1) * eased;
      return { matrix: around(middle, [scale, 0, 0, scale, 0, 0]), opacity: 1 };
    }
    case "fade":
      return { matrix: IDENTITY, opacity: motion.to === "in" ? eased : 1 - eased };
    case "blink":
      return {
        matrix: IDENTITY,
        opacity: progress < 0.5 ? 1 - easeInOut(2 * progress) : easeInOut(2 * progress - 1),
      };
  }
}

export function boundsOfMotion(
  shape: Shape,
  { motion, middle: [middleX, middleY] }: Moving,
): Bounds | null {
  const drawn = drawnBounds(shape);
  const withEffects = boundsWithEffects(shape);
  if (!drawn || !withEffects) return null;
  let left = drawn.x;
  let top = drawn.y;
  let right = drawn.x + drawn.width;
  let bottom = drawn.y + drawn.height;
  if (motion.type === "move") {
    left += Math.min(0, motion.x);
    right += Math.max(0, motion.x);
    top += Math.min(0, motion.y);
    bottom += Math.max(0, motion.y);
  } else if (motion.type === "scale") {
    const scale = Math.max(1, motion.scale);
    left = middleX + (left - middleX) * scale;
    right = middleX + (right - middleX) * scale;
    top = middleY + (top - middleY) * scale;
    bottom = middleY + (bottom - middleY) * scale;
  } else if (motion.type === "rotate") {
    const reach = Math.hypot(
      Math.max(middleX - left, right - middleX),
      Math.max(middleY - top, bottom - middleY),
    );
    [left, right] = [middleX - reach, middleX + reach];
    [top, bottom] = [middleY - reach, middleY + reach];
  }
  return {
    x: left + withEffects.x - drawn.x,
    y: top + withEffects.y - drawn.y,
    width: right - left + withEffects.width - drawn.width,
    height: bottom - top + withEffects.height - drawn.height,
  };
}
