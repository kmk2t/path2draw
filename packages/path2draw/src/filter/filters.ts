import type { Bounds } from "../core/bounds.ts";
import type { ShapeFilter } from "../core/types.ts";
import { GLITCH_REACH, glitch } from "./kinds/glitch.ts";
import { mosaic, squaresOf } from "./kinds/mosaic.ts";
import type { Round } from "./stages.ts";

/** A filter on a shape: what it does and when, and the box in which the picture is before and after it. */
export interface PlacedFilter {
  readonly type: ShapeFilter["type"];
  readonly round: Round;
  readonly box: Bounds;
}

const roundOf = (filter: ShapeFilter, box: Bounds, heightAtRest: number): Round => {
  switch (filter.type) {
    case "glitch":
      return glitch(filter, { height: box.height, heightAtRest });
    case "mosaic":
      return mosaic(filter);
  }
};

function roomFor(filter: ShapeFilter, { x, y, width, height }: Bounds): Bounds {
  switch (filter.type) {
    case "glitch": {
      const reach = Math.ceil((filter.amount ?? 12) * GLITCH_REACH);
      return { x: x - reach, y, width: width + 2 * reach, height };
    }
    case "mosaic": {
      // Whole squares: the finer ones are never more in a row than the coarse ones are wide
      const [most = 1] = squaresOf(filter);
      const whole = (size: number) => Math.ceil(size / most) * most;
      return { x, y, width: whole(width), height: whole(height) };
    }
  }
}

/** The filters in their order, each in the box that the one before it leaves. `drawn` is the box of all that is drawn while it plays. */
export function placeFilters(
  filters: readonly ShapeFilter[],
  drawn: Bounds,
  heightAtRest: number,
): PlacedFilter[] {
  let box: Bounds = {
    x: Math.floor(drawn.x),
    y: Math.floor(drawn.y),
    width: Math.ceil(drawn.x + drawn.width) - Math.floor(drawn.x),
    height: Math.ceil(drawn.y + drawn.height) - Math.floor(drawn.y),
  };
  return filters.map((filter) => {
    box = roomFor(filter, box);
    return { type: filter.type, box, round: roundOf(filter, box, heightAtRest) };
  });
}

/** When the filter ends by itself, in seconds; `undefined` for one that goes on as long as the drawing plays. */
export const endOf = (filter: ShapeFilter): number | undefined =>
  filter.type === "mosaic" ? (filter.delay ?? 0) + filter.duration : undefined;

/** One round, in seconds, for a preview. */
export const secondsOf = (filter: ShapeFilter): number =>
  endOf(filter) ?? roundOf(filter, { x: 0, y: 0, width: 1, height: 1 }, 1).seconds;
