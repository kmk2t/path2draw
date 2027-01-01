import type { Scene, Shape } from "../core/types.ts";
import { type PlacedFilter, placeFilters } from "../filter/filters.ts";
import { boundsOfMotion, filtersOf, motionsOf, movingAround } from "./motion.ts";

const known = new WeakMap<Scene["shapes"], ReadonlyMap<string, readonly PlacedFilter[]>>();

/**
 * The filters of each shape that has some. They are in a box around the whole way of the shape, so that
 * it moves below its bands and squares, and those do not move with it.
 */
export function placedFiltersOf(
  scene: Pick<Scene, "shapes">,
): ReadonlyMap<string, readonly PlacedFilter[]> {
  let all = known.get(scene.shapes);
  if (!all) {
    const motions = motionsOf(scene);
    const placed = (shape: Shape): PlacedFilter[] => {
      const filters = filtersOf(shape);
      if (!filters.length) return [];
      const own = motions.shapes.get(shape.id);
      const atRest = boundsOfMotion(shape);
      const wholeWay = boundsOfMotion(
        shape,
        ...movingAround(shape, motions),
        ...(own ? [own] : []),
      );
      return atRest && wholeWay ? placeFilters(filters, wholeWay, atRest.height) : [];
    };
    all = new Map(
      Object.values(scene.shapes).flatMap((shape) => {
        const filters = placed(shape);
        return filters.length ? [[shape.id, filters] as const] : [];
      }),
    );
    known.set(scene.shapes, all);
  }
  return all;
}
