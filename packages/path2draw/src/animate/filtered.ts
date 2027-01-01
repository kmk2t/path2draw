import type { Scene } from "../core/types.ts";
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
    const placed = new Map<string, readonly PlacedFilter[]>();
    for (const shape of Object.values(scene.shapes)) {
      const filters = filtersOf(shape);
      if (!filters.length) continue;
      const own = motions.shapes.get(shape.id);
      const atRest = boundsOfMotion(shape);
      const wholeWay = boundsOfMotion(
        shape,
        ...movingAround(shape, motions),
        ...(own ? [own] : []),
      );
      if (atRest && wholeWay) placed.set(shape.id, placeFilters(filters, wholeWay, atRest.height));
    }
    all = placed;
    known.set(scene.shapes, all);
  }
  return all;
}
