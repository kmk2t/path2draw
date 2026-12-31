import { type Bounds, givenBounds } from "./bounds.ts";
import { IDENTITY, type Matrix } from "./matrix.ts";
import type { PathShape, StrokeShape } from "./types.ts";
import { core } from "./wasm/core.ts";

type Source = Pick<PathShape, "type" | "d"> | Pick<StrokeShape, "type" | "points">;

const OF_STROKE = 1;
const WITH_TRANSFORM = 2;
export const WITH_DATA = 4;

export function geometry(shape: Source, transform: Matrix | undefined, as: number): boolean {
  const { run, putText, putNumbers } = core();
  const matrix = transform ?? IDENTITY;
  const how = as | (transform ? WITH_TRANSFORM : 0);
  const isWhole =
    shape.type === "stroke"
      ? run.geometry(...putNumbers(shape.points, matrix), how | OF_STROKE)
      : run.geometry(...putText(shape.d, matrix), how);
  return isWhole !== 0;
}

export function curveBounds(shape: Source, transform?: Matrix): Bounds | null {
  geometry(shape, transform, 0);
  return givenBounds();
}

export function curveData(shape: Source, transform?: Matrix): { d: string; bounds: Bounds | null } {
  geometry(shape, transform, WITH_DATA);
  return { d: core().text(), bounds: givenBounds() };
}
