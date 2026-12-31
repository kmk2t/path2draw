import type { Bounds } from "../core/bounds.ts";
import { formatNumber } from "../core/commands.ts";
import { boundsWithEffects, drawnBounds } from "../core/drawn-bounds.ts";
import { groupsOf, idOf, motionOfGroup, type Path, pathsOf } from "../core/groups.ts";
import { imageOf } from "../core/image.ts";
import { applyToPoint, IDENTITY, isIdentity, type Matrix } from "../core/matrix.ts";
import { sortedShapes } from "../core/patch.ts";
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

export interface Motions {
  readonly shapes: ReadonlyMap<string, Moving>;
  readonly groups: ReadonlyMap<Path, Moving>;
}

export function isPainted(shape: Shape): boolean {
  if (shape.hidden) return false;
  const { fill, stroke } = resolveStyle(shape.style);
  return !!(imageOf(shape) || fill || (stroke && !(shape.type === "path" && shape.text)));
}

export function movingOf(shape: Shape): Moving | undefined {
  if (shape.type !== "path" || !shape.motion || !isPainted(shape)) return undefined;
  const box = shapeGeometry(shape)?.bounds;
  if (!box) return undefined;
  return { motion: shape.motion, middle: [box.x + box.width / 2, box.y + box.height / 2] };
}

function movingGroupsOf(scene: Pick<Scene, "shapes">): Map<Path, Moving> {
  const moving = new Map<Path, Moving>();
  const shapes = sortedShapes(scene);
  if (!shapes.some((shape) => shape.type === "path" && shape.groupMotions)) return moving;
  for (const [path, members] of groupsOf(shapes)) {
    const motion = motionOfGroup(members, idOf(path));
    if (!motion) continue;
    const sides = around(
      members.flatMap((shape) => (isPainted(shape) && shapeGeometry(shape)?.bounds) || []),
    );
    if (!sides) continue;
    const [left, top, right, bottom] = sides;
    moving.set(path, { motion, middle: [(left + right) / 2, (top + bottom) / 2] });
  }
  return moving;
}

const known = new WeakMap<Scene["shapes"], Motions>();

export function motionsOf(scene: Pick<Scene, "shapes">, only?: string): Motions {
  let all = known.get(scene.shapes);
  if (!all) {
    const shapes = new Map<string, Moving>();
    for (const [id, shape] of Object.entries(scene.shapes)) {
      const moving = movingOf(shape);
      if (moving) shapes.set(id, moving);
    }
    all = { shapes, groups: movingGroupsOf(scene) };
    known.set(scene.shapes, all);
  }
  if (only === undefined) return all;
  const isShape = Object.hasOwn(scene.shapes, only);
  return {
    shapes: new Map([...all.shapes].filter(([id]) => id === only)),
    groups: new Map([...all.groups].filter(([path]) => !isShape && idOf(path) === only)),
  };
}

export const movingAround = (shape: Shape, { groups }: Motions): Moving[] =>
  pathsOf(shape).flatMap((path) => groups.get(path) ?? []);

const each = ({ shapes, groups }: Motions): ShapeMotion[] =>
  [...shapes.values(), ...groups.values()].map(({ motion }) => motion);

export function lengthOf(scene: Pick<Scene, "shapes">): { seconds: number; endless: boolean } {
  let seconds = 0;
  let endless = false;
  for (const motion of each(motionsOf(scene))) {
    if ((motion.repeat ?? "once") === "once") {
      seconds = Math.max(seconds, (motion.delay ?? 0) + motion.duration);
    } else endless = true;
  }
  return { seconds, endless };
}

export function secondsOfOneRound(motions: Motions): number {
  return Math.max(
    0,
    ...each(motions).map(
      ({ delay = 0, duration, repeat }) => delay + duration * (repeat === "alternate" ? 2 : 1),
    ),
  );
}

/** Where on the curve of `ease-in-out` of CSS, `cubic-bezier(0.42, 0, 0.58, 1)`, `x` is. */
function placeOnTheCurve(x: number): number {
  let t = x;
  for (let i = 0; i < 8; i++) {
    const left = 1 - t;
    const reached = 1.26 * t * left * left + 1.74 * t * t * left + t * t * t;
    const slope = 1.26 * left * left + 0.96 * t * left + 1.26 * t * t;
    t -= (reached - x) / slope;
  }
  return t;
}

const heightAt = (t: number): number => t * t * (3 - 2 * t);

/** `ease-in-out` of CSS. */
export const easeInOut = (x: number): number => heightAt(placeOnTheCurve(x));

/** The part of `ease-in-out` from 0 to `x` (more than 0): how far it comes, and a curve of CSS for it alone. */
export function easingUntil(x: number): { readonly reached: number; readonly css: string } {
  const t = placeOnTheCurve(x);
  const secondX = 2 * (1 - t) * t * 0.42 + t * t * 0.58;
  const curve = [(0.42 * t) / x, 0, secondX / x, 1 / (3 - 2 * t)];
  return {
    reached: heightAt(t),
    css: `cubic-bezier(${curve.map((value) => formatNumber(value, 6)).join(",")})`,
  };
}

export function progressAt({ duration, delay = 0, repeat }: ShapeMotion, seconds: number): number {
  const rounds = Math.max(0, seconds - delay) / duration;
  if (repeat === "loop") return rounds % 1;
  if (repeat === "alternate") return 1 - Math.abs(1 - (rounds % 2));
  return Math.min(1, rounds);
}

const aroundPoint = ([x, y]: Moving["middle"], [a, b, c, d]: Matrix): Matrix => [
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
      return { matrix: aroundPoint(middle, [cos, sin, -sin, cos, 0, 0]), opacity: 1 };
    }
    case "scale": {
      const scale = 1 + (motion.scale - 1) * eased;
      return { matrix: aroundPoint(middle, [scale, 0, 0, scale, 0, 0]), opacity: 1 };
    }
    case "fade":
      return { matrix: IDENTITY, opacity: motion.to === "in" ? eased : 1 - eased };
    case "draw":
      return { matrix: IDENTITY, opacity: 1 };
    case "blink":
      return {
        matrix: IDENTITY,
        opacity: progress < 0.5 ? 1 - easeInOut(2 * progress) : easeInOut(2 * progress - 1),
      };
  }
}

type Sides = readonly [left: number, top: number, right: number, bottom: number];

const sidesOf = ({ x, y, width, height }: Bounds): Sides => [x, y, x + width, y + height];

function around(boxes: readonly Bounds[]): Sides | undefined {
  if (!boxes.length) return undefined;
  const sides = boxes.map(sidesOf);
  return [
    Math.min(...sides.map(([left]) => left)),
    Math.min(...sides.map(([, top]) => top)),
    Math.max(...sides.map(([, , right]) => right)),
    Math.max(...sides.map(([, , , bottom]) => bottom)),
  ];
}

function sidesOfTheWholeWay(
  [left, top, right, bottom]: Sides,
  { motion, middle: [middleX, middleY] }: Moving,
): Sides {
  if (motion.type === "move") {
    return [
      left + Math.min(0, motion.x),
      top + Math.min(0, motion.y),
      right + Math.max(0, motion.x),
      bottom + Math.max(0, motion.y),
    ];
  }
  if (motion.type === "scale") {
    const scales = [Math.max(1, motion.scale), Math.min(1, motion.scale)];
    const reached = (side: number, middle: number) =>
      scales.map((scale) => middle + (side - middle) * scale);
    return [
      Math.min(...reached(left, middleX)),
      Math.min(...reached(top, middleY)),
      Math.max(...reached(right, middleX)),
      Math.max(...reached(bottom, middleY)),
    ];
  }
  if (motion.type === "rotate") {
    const reach = Math.hypot(
      Math.max(middleX - left, right - middleX),
      Math.max(middleY - top, bottom - middleY),
    );
    return [middleX - reach, middleY - reach, middleX + reach, middleY + reach];
  }
  return [left, top, right, bottom];
}

function withEffects(shape: Shape, drawn: Bounds, [left, top, right, bottom]: Sides): Bounds {
  const effects = boundsWithEffects(shape) ?? drawn;
  return {
    x: left + effects.x - drawn.x,
    y: top + effects.y - drawn.y,
    width: right - left + effects.width - drawn.width,
    height: bottom - top + effects.height - drawn.height,
  };
}

export function boundsOfMotion(shape: Shape, ...outermostFirst: readonly Moving[]): Bounds | null {
  const drawn = drawnBounds(shape);
  return (
    drawn &&
    withEffects(shape, drawn, outermostFirst.reduceRight(sidesOfTheWholeWay, sidesOf(drawn)))
  );
}

export function boundsAt(
  placed: readonly { readonly shape: Shape; readonly matrix: Matrix }[],
): Bounds | undefined {
  const sides = around(
    placed.flatMap(({ shape, matrix }) => {
      const drawn = drawnBounds(shape);
      if (!drawn || isIdentity(matrix)) return boundsWithEffects(shape) ?? [];
      const [a, b, c, d] = matrix;
      const { x, y, width, height } = drawn;
      const [middleX, middleY] = applyToPoint(matrix, x + width / 2, y + height / 2);
      const halfWidth = (Math.abs(a) * width + Math.abs(c) * height) / 2;
      const halfHeight = (Math.abs(b) * width + Math.abs(d) * height) / 2;
      return withEffects(shape, drawn, [
        middleX - halfWidth,
        middleY - halfHeight,
        middleX + halfWidth,
        middleY + halfHeight,
      ]);
    }),
  );
  if (!sides) return undefined;
  const [left, top, right, bottom] = sides;
  return { x: left, y: top, width: right - left, height: bottom - top };
}
