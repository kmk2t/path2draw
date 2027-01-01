import type { Bounds } from "../core/bounds.ts";
import { boundsWithEffects, drawnBounds } from "../core/drawn-bounds.ts";
import {
  filtersOfGroup,
  groupsOf,
  idOf,
  motionOfGroup,
  type Path,
  pathsOf,
} from "../core/groups.ts";
import { imageOf } from "../core/image.ts";
import { applyToPoint, IDENTITY, isIdentity, type Matrix } from "../core/matrix.ts";
import { sortedShapes } from "../core/patch.ts";
import { resolveStyle } from "../core/style.ts";
import type { Scene, Shape, ShapeFilter, ShapeMotion } from "../core/types.ts";
import { shapeGeometry } from "../pointer/internals.ts";
import { curveOf, ease } from "./easing.ts";
import type { MorphInPlace } from "./look.ts";
import { morphedShape, morphOf } from "./morph.ts";

export interface Pose {
  readonly matrix: Matrix;
  readonly opacity: number;
}

export interface Moving {
  readonly motion: ShapeMotion;
  readonly middle: readonly [x: number, y: number];
  /** The shape that a morph starts with, and the form that it ends with */
  readonly start?: Shape;
  readonly end?: Shape;
}

export interface Motions {
  readonly shapes: ReadonlyMap<string, Moving>;
  readonly groups: ReadonlyMap<Path, Moving>;
  readonly filters: {
    readonly shapes: ReadonlyMap<string, readonly ShapeFilter[]>;
    readonly groups: ReadonlyMap<Path, readonly ShapeFilter[]>;
  };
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
  const { motion } = shape;
  const middle = [box.x + box.width / 2, box.y + box.height / 2] as const;
  if (motion.type !== "morph") return { motion, middle };
  return morphOf(shape) && { motion, middle, start: shape, end: morphedShape(shape, 1) };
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

/** The times of a filter are those of a motion: it takes the shape as it is away, as a fade takes the shape. */
export const asFade = ({ to = "out", ...times }: ShapeFilter): ShapeMotion => ({
  ...times,
  type: "fade",
  to,
});

const isDrawn = (shape: Shape): boolean => isPainted(shape) && !!shapeGeometry(shape)?.bounds;

function filtersIn(scene: Pick<Scene, "shapes">): Motions["filters"] {
  const shapes = new Map<string, readonly ShapeFilter[]>();
  const groups = new Map<Path, readonly ShapeFilter[]>();
  const all = sortedShapes(scene).filter((shape) => shape.type === "path");
  for (const shape of all) {
    if (shape.filter && isDrawn(shape)) shapes.set(shape.id, shape.filter);
  }
  if (all.some(({ groupFilters }) => groupFilters)) {
    for (const [path, members] of groupsOf(all)) {
      const filters = filtersOfGroup(members, idOf(path));
      if (filters && members.some(isDrawn)) groups.set(path, filters);
    }
  }
  return { shapes, groups };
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
    all = { shapes, groups: movingGroupsOf(scene), filters: filtersIn(scene) };
    known.set(scene.shapes, all);
  }
  if (only === undefined) return all;
  const isShape = Object.hasOwn(scene.shapes, only);
  const shape = <T>(of: ReadonlyMap<string, T>) => new Map([...of].filter(([id]) => id === only));
  const { filters } = all;
  const group = <T>(of: ReadonlyMap<Path, T>) =>
    new Map([...of].filter(([path]) => !isShape && idOf(path) === only));
  return {
    shapes: new Map(
      [...all.shapes].filter(([id, { motion }]) => ((motion as MorphInPlace).group ?? id) === only),
    ),
    groups: group(all.groups),
    filters: { shapes: shape(filters.shapes), groups: group(filters.groups) },
  };
}

const withoutThem = new WeakMap<Scene["shapes"], { held: readonly string[]; motions: Motions }>();

/** The motions without those of the shapes `held`, and of the groups they are in. */
export function motionsWithout(scene: Pick<Scene, "shapes">, held: readonly string[]): Motions {
  const all = motionsOf(scene);
  if (!held.length) return all;
  const found = withoutThem.get(scene.shapes);
  if (found?.held === held) return found.motions;
  const ids = new Set(held);
  const paths = new Set(
    held.flatMap((id) =>
      Object.hasOwn(scene.shapes, id) ? pathsOf(scene.shapes[id] as Shape) : [],
    ),
  );
  const rest = <K, T>(of: ReadonlyMap<K, T>, without: ReadonlySet<K>) =>
    new Map([...of].filter(([key]) => !without.has(key)));
  const motions: Motions = {
    shapes: rest(all.shapes, ids),
    groups: rest(all.groups, paths),
    filters: { shapes: rest(all.filters.shapes, ids), groups: rest(all.filters.groups, paths) },
  };
  withoutThem.set(scene.shapes, { held, motions });
  return motions;
}

export const together = (a: Motions, b: Motions): Motions => ({
  shapes: new Map([...a.shapes, ...b.shapes]),
  groups: new Map([...a.groups, ...b.groups]),
  filters: {
    shapes: new Map([...a.filters.shapes, ...b.filters.shapes]),
    groups: new Map([...a.filters.groups, ...b.filters.groups]),
  },
});

/** Whether anything changes how the shape looks while the motions play. */
export const movesIn = (shape: Shape, { shapes, groups, filters }: Motions): boolean =>
  shapes.has(shape.id) ||
  filters.shapes.has(shape.id) ||
  ((groups.size > 0 || filters.groups.size > 0) &&
    pathsOf(shape).some((path) => groups.has(path) || filters.groups.has(path)));

/** What has times of its own: the motions, and the filters as they are. */
export const timed = ({ shapes, groups, filters }: Motions): (ShapeMotion | ShapeFilter)[] => [
  ...[...shapes.values(), ...groups.values()].map(({ motion }) => motion),
  ...[...filters.shapes.values(), ...filters.groups.values()].flat(),
];

export const movingAround = (shape: Shape, { groups }: Motions): Moving[] =>
  pathsOf(shape).flatMap((path) => groups.get(path) ?? []);

const isFilter = (of: ShapeMotion | ShapeFilter): of is ShapeFilter =>
  of.type === "glitch" || of.type === "mosaic";

const each = (motions: Motions): ShapeMotion[] =>
  timed(motions).map((of) => (isFilter(of) ? asFade(of) : of));

/** Whether anything of a drawing changes while it plays. */
export const isMoving = (motions: Motions): boolean => each(motions).length > 0;

export function lengthOf(scene: Pick<Scene, "shapes">): { seconds: number; endless: boolean } {
  let seconds = 0;
  let endless = false;
  for (const motion of each(motionsOf(scene))) {
    if ((motion.repeat ?? "once") === "once") {
      seconds = Math.max(seconds, (motion.delay ?? 0) + roundOf(motion));
    } else endless = true;
  }
  return { seconds, endless };
}

export function secondsOfOneRound(motions: Motions): number {
  return Math.max(
    0,
    ...each(motions).map(
      (motion) => (motion.delay ?? 0) + roundOf(motion) * (motion.repeat === "alternate" ? 2 : 1),
    ),
  );
}

export const STAY_SECONDS = 1;

const stayOf = (motion: ShapeMotion): number =>
  "to" in motion && motion.to === "in-out" ? (motion.stay ?? STAY_SECONDS) : 0;

/** The seconds of a motion from its start to its end, once. */
export const roundOf = (motion: ShapeMotion): number =>
  "to" in motion && motion.to === "in-out" ? 2 * motion.duration + stayOf(motion) : motion.duration;

/** The part (0 to 1) of its round a motion is in, in time. */
export function progressAt(motion: ShapeMotion, seconds: number): number {
  const { delay = 0, repeat } = motion;
  const rounds = Math.max(0, seconds - delay) / roundOf(motion);
  if (repeat === "loop") return rounds % 1;
  if (repeat === "alternate") return 1 - Math.abs(1 - (rounds % 2));
  return Math.min(1, rounds);
}

/** Without a `to`, a shape appears, and a morph goes away from the form of the shape. */
export const toOf = (motion: ShapeMotion): "in" | "out" | "in-out" =>
  ("to" in motion && motion.to) || (motion.type === "morph" ? "out" : "in");

/** How much (0 to 1) there is of a shape that appears or disappears. */
export function presenceAt(motion: ShapeMotion, seconds: number): number {
  const progress = progressAt(motion, seconds);
  const curve = curveOf(motion);
  const to = toOf(motion);
  if (to === "out") return 1 - ease(curve, progress);
  if (to !== "in-out") return ease(curve, progress);
  const way = motion.duration / roundOf(motion);
  if (progress < way) return ease(curve, progress / way);
  return 1 - ease(curve, Math.max(0, progress - 1 + way) / way);
}

/** How far (0 to 1) a morph is from the form of its shape. */
export const morphedAt = (motion: ShapeMotion, seconds: number): number =>
  1 - presenceAt(motion, seconds);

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
  const curve = curveOf(motion);
  const eased = ease(curve, progress);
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
      return { matrix: IDENTITY, opacity: presenceAt(motion, seconds) };
    case "draw":
    case "morph":
      return { matrix: IDENTITY, opacity: 1 };
    case "blink":
      return {
        matrix: IDENTITY,
        opacity: progress < 0.5 ? 1 - ease(curve, 2 * progress) : ease(curve, 2 * progress - 1),
      };
  }
}

type Sides = readonly [left: number, top: number, right: number, bottom: number];

const sidesOf = ({ x, y, width, height }: Bounds): Sides => [x, y, x + width, y + height];

export function around(boxes: readonly Bounds[]): Sides | undefined {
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
  { motion, middle: [middleX, middleY], end }: Moving,
): Sides {
  const drawnAtTheEnd = end && drawnBounds(end);
  if (drawnAtTheEnd) {
    const [endLeft, endTop, endRight, endBottom] = sidesOf(drawnAtTheEnd);
    return [
      Math.min(left, endLeft),
      Math.min(top, endTop),
      Math.max(right, endRight),
      Math.max(bottom, endBottom),
    ];
  }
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
  placed: readonly {
    readonly shape: Shape;
    readonly matrix: Matrix;
    /** The box of the shape after its filters */
    readonly filtered?: Bounds | undefined;
  }[],
): Bounds | undefined {
  const sides = around(
    placed.flatMap(({ shape, matrix, filtered }) => {
      if (filtered) return filtered;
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
