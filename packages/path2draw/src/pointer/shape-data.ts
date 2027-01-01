import { strokeAsPath } from "../core/data.ts";
import type { Matrix, PathShape, Shape, ShapeFilter, ShapeMotion, Style } from "../core/types.ts";
import type { PathStyle, ShapeData } from "../publicInterface.ts";

const dataOf = new WeakMap<Shape, ShapeData>();
const shapeOf = new WeakMap<ShapeData, Shape>();
const liveDataOf = new WeakMap<Shape, ShapeData>();

function frozenStyle(style: Style): PathStyle {
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(style)) {
    if (value !== undefined) copy[key] = Array.isArray(value) ? Object.freeze([...value]) : value;
  }
  return Object.freeze(copy) as PathStyle;
}

const frozenMotion = (motion: ShapeMotion): ShapeMotion =>
  Object.freeze(
    motion.type === "morph" && motion.style
      ? { ...motion, style: frozenStyle(motion.style) }
      : { ...motion },
  );

const frozenFilters = (filters: readonly ShapeFilter[]): readonly ShapeFilter[] =>
  Object.freeze(filters.map((one) => Object.freeze({ ...one })));

const frozenOfGroups = <T>(all: Readonly<Record<string, T>>, frozen: (one: T) => T) =>
  Object.freeze(Object.fromEntries(Object.entries(all).map(([id, one]) => [id, frozen(one)])));

/** The frozen `ShapeData` of a shape of the scene: the same object for as long as the shape object is the same. */
export function shapeDataOf(shape: Shape, straight = false): ShapeData {
  const cache = straight && shape.type === "stroke" ? liveDataOf : dataOf;
  const known = cache.get(shape);
  if (known) return known;
  const path: PathShape = shape.type === "stroke" ? strokeAsPath(shape, straight) : shape;
  const data: ShapeData = Object.freeze({
    id: path.id,
    z: path.z,
    d: path.d,
    style: frozenStyle(path.style),
    ...(path.transform && {
      transform: Object.freeze([...path.transform]) as unknown as Matrix,
    }),
    ...(path.hidden && { hidden: true as const }),
    ...(path.locked && { locked: true as const }),
    ...(path.text && { text: Object.freeze({ ...path.text }) }),
    ...(path.image && { image: Object.freeze({ ...path.image }) }),
    ...(path.groups && { groups: Object.freeze([...path.groups]) }),
    ...(path.motion && { motion: frozenMotion(path.motion) }),
    ...(path.filter && { filter: frozenFilters(path.filter) }),
    ...(path.groupMotions && {
      groupMotions: frozenOfGroups(path.groupMotions, frozenMotion),
    }),
    ...(path.groupFilters && { groupFilters: frozenOfGroups(path.groupFilters, frozenFilters) }),
  });
  cache.set(shape, data);
  shapeOf.set(data, path);
  return data;
}

/** The shape of the scene a `ShapeData` was made from, or a shape made from the values of one written elsewhere. */
export function shapeFromData(data: ShapeData): Shape {
  const known = shapeOf.get(data);
  if (known) return known;
  const shape: PathShape = {
    type: "path",
    id: data.id,
    z: data.z,
    d: data.d,
    style: data.style as Style,
    ...(data.transform && { transform: data.transform }),
    ...(data.hidden && { hidden: true as const }),
    ...(data.locked && { locked: true as const }),
    ...(data.text && { text: data.text }),
    ...(data.image && { image: data.image }),
    ...(data.groups && { groups: data.groups }),
    ...(data.motion && { motion: data.motion }),
    ...(data.groupMotions && { groupMotions: data.groupMotions }),
    ...(data.filter && { filter: data.filter }),
    ...(data.groupFilters && { groupFilters: data.groupFilters }),
  };
  shapeOf.set(data, shape);
  return shape;
}
