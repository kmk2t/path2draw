import type { Matrix, PathShape, Shape, ShapeFilter, StrokeShape, Style } from "../core/types.ts";
import type { PathStyle, ShapeData } from "../publicInterface.ts";
import { penLineData } from "../wasm/shapes.ts";

const dataOf = new WeakMap<Shape, ShapeData>();
const shapeOf = new WeakMap<ShapeData, Shape>();
const liveDataOf = new WeakMap<Shape, ShapeData>();

/** The style itself, which belongs to the drawing and never changes, where it has only plain values */
function frozenStyle(style: Style): PathStyle {
  if (Object.isFrozen(style)) return style as PathStyle;
  const isPlain = (value: unknown) => value !== undefined && typeof value !== "object";
  if (Object.values(style).every(isPlain)) return Object.freeze(style) as PathStyle;
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(style)) {
    if (value !== undefined) copy[key] = Array.isArray(value) ? Object.freeze([...value]) : value;
  }
  return Object.freeze(copy) as PathStyle;
}

const frozenFilters = (filters: readonly ShapeFilter[]): readonly ShapeFilter[] =>
  Object.freeze(filters.map((one) => Object.freeze({ ...one })));

const frozenOfGroups = <T>(all: Readonly<Record<string, T>>, frozen: (one: T) => T) =>
  Object.freeze(Object.fromEntries(Object.entries(all).map(([id, one]) => [id, frozen(one)])));

/** A line that the pen still draws as a path: as it is saved on release, or from point to point */
function strokeAsPath(stroke: StrokeShape, straight: boolean): PathShape {
  const { type: _type, points: _points, pressures: _pressures, ...rest } = stroke;
  return { ...rest, type: "path", d: penLineData(stroke, straight) };
}

/** The frozen `ShapeData` of a shape of the scene: the same object for as long as the shape object is the same. */
export function shapeDataOf(shape: Shape, straight = false): ShapeData {
  const cache = straight && shape.type === "stroke" ? liveDataOf : dataOf;
  const known = cache.get(shape);
  if (known) return known;
  const path: PathShape = shape.type === "stroke" ? strokeAsPath(shape, straight) : shape;
  const { id, z, d, transform, hidden, locked, text, image, groups, motion, filter } = path;
  const { groupMotions, groupFilters } = path;
  const data: { -readonly [Name in keyof ShapeData]: ShapeData[Name] } = {
    id,
    z,
    d,
    style: frozenStyle(path.style),
  };
  // One by one, as spreading what is not there takes long for very many shapes
  if (transform) data.transform = Object.freeze([...transform]) as unknown as Matrix;
  if (hidden) data.hidden = true;
  if (locked) data.locked = true;
  if (text) data.text = Object.freeze({ ...text });
  if (image) data.image = Object.freeze({ ...image });
  if (groups) data.groups = Object.freeze([...groups]);
  if (motion) data.motion = Object.freeze({ ...motion });
  if (filter) data.filter = frozenFilters(filter);
  if (groupMotions) {
    data.groupMotions = frozenOfGroups(groupMotions, (one) => Object.freeze({ ...one }));
  }
  if (groupFilters) data.groupFilters = frozenOfGroups(groupFilters, frozenFilters);
  Object.freeze(data);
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
