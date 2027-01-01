import type { Bounds } from "../core/bounds.ts";
import { type Path, pathsOf } from "../core/groups.ts";
import type { Scene, Shape } from "../core/types.ts";
import { type PlacedFilter, placeFilters } from "../filter/filters.ts";
import { around, boundsOfMotion, isPainted, motionsOf, movingAround } from "./motion.ts";

export interface PlacedFilters {
  readonly shapes: ReadonlyMap<string, readonly PlacedFilter[]>;
  readonly groups: ReadonlyMap<Path, readonly PlacedFilter[]>;
}

const known = new WeakMap<Scene["shapes"], PlacedFilters>();

function boxAround(boxes: readonly Bounds[]): Bounds | undefined {
  const sides = around(boxes);
  if (!sides) return undefined;
  const [left, top, right, bottom] = sides;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

const atRestOf = (shape: Shape): Bounds | null => (isPainted(shape) ? boundsOfMotion(shape) : null);

/**
 * The filters of each shape and of each group that has some. They are in a box around the whole way of
 * the shapes, so that those move below its bands and squares, which do not move with them.
 */
export function placedFiltersOf(scene: Pick<Scene, "shapes">): PlacedFilters {
  const cached = known.get(scene.shapes);
  if (cached) return cached;
  const motions = motionsOf(scene);
  const shapes = new Map<string, readonly PlacedFilter[]>();
  const groups = new Map<Path, readonly PlacedFilter[]>();
  const { filters } = motions;
  /** The box of each shape, or the one in which its innermost filters leave it */
  const boxes = new Map<Shape, Bounds>();
  const isNeeded = filters.shapes.size + filters.groups.size > 0;
  for (const shape of isNeeded ? Object.values(scene.shapes) : []) {
    const own = motions.shapes.get(shape.id);
    const atRest = atRestOf(shape);
    const wholeWay = boundsOfMotion(shape, ...movingAround(shape, motions), ...(own ? [own] : []));
    if (!atRest || !wholeWay) continue;
    const ofShape = filters.shapes.get(shape.id);
    const placed = ofShape && placeFilters(ofShape, wholeWay, atRest.height);
    if (placed) shapes.set(shape.id, placed);
    boxes.set(shape, placed?.at(-1)?.box ?? wholeWay);
  }
  // A group comes before those inside it, which are done first
  for (const [path, ofGroup] of [...filters.groups].reverse()) {
    const members = [...boxes.keys()].filter((shape) => pathsOf(shape).includes(path));
    const drawn = boxAround(members.flatMap((shape) => boxes.get(shape) ?? []));
    const atRest = boxAround(members.flatMap((shape) => atRestOf(shape) ?? []));
    if (!drawn || !atRest) continue;
    const placed = placeFilters(ofGroup, drawn, atRest.height);
    groups.set(path, placed);
    const box = placed.at(-1)?.box;
    if (box) for (const shape of members) boxes.set(shape, box);
  }
  const all = { shapes, groups };
  known.set(scene.shapes, all);
  return all;
}
