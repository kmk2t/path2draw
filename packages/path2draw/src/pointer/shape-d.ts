import type { Bounds } from "../core/bounds.ts";
import { curveData } from "../core/geometry.ts";
import type { Shape } from "../core/types.ts";

export function shapePathData(shape: Shape): string | undefined {
  return shapeGeometry(shape)?.d;
}

type Geometry = { readonly d: string; readonly bounds: Readonly<Bounds> | null };

const geometries = new WeakMap<Shape, Geometry | undefined>();

export function shapeGeometry(shape: Shape): Geometry | undefined {
  if (geometries.has(shape)) return geometries.get(shape);
  const geometry =
    shape.type === "path" || shape.type === "stroke"
      ? curveData(shape, shape.transform)
      : undefined;
  geometries.set(shape, geometry);
  return geometry;
}
