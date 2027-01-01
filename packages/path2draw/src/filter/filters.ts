import type { Bounds } from "../core/bounds.ts";
import type { ShapeFilter } from "../core/types.ts";
import { GLITCH_REACH, glitch } from "./kinds/glitch.ts";
import { mosaic, squaresOf } from "./kinds/mosaic.ts";
import type { Kind } from "./stages.ts";

/** A filter on a shape: what it does, and the box in which the picture is after it. */
export interface PlacedFilter {
  readonly filter: ShapeFilter;
  readonly stagesAt: Kind;
  readonly box: Bounds;
}

const AMOUNT = 16;

function placed({ type, amount = AMOUNT }: ShapeFilter, before: Bounds, heightAtRest: number) {
  const { x, y, width, height } = before;
  switch (type) {
    case "glitch": {
      const reach = Math.ceil(amount * GLITCH_REACH);
      const box = { x: x - reach, y, width: width + 2 * reach, height };
      return { box, stagesAt: glitch(amount, height, heightAtRest) };
    }
    case "mosaic": {
      // Whole squares of the coarsest, with room for the finer one in which the picture ends
      const [most = 1, finer = 0] = squaresOf(amount);
      const whole = (size: number) => Math.ceil((size + finer) / most) * most;
      const box = { x, y, width: whole(width), height: whole(height) };
      return { box, stagesAt: mosaic(amount) };
    }
  }
}

/** The filters in their order, each in the box that the one before it leaves. `drawn` is the box of all that is drawn while it plays. */
export function placeFilters(
  filters: readonly ShapeFilter[],
  drawn: Bounds,
  heightAtRest: number,
): PlacedFilter[] {
  const [x, y] = [Math.floor(drawn.x), Math.floor(drawn.y)];
  let box: Bounds = {
    x,
    y,
    width: Math.ceil(drawn.x + drawn.width) - x,
    height: Math.ceil(drawn.y + drawn.height) - y,
  };
  return filters.map((filter) => {
    const next = placed(filter, box, heightAtRest);
    box = next.box;
    return { filter, ...next };
  });
}
