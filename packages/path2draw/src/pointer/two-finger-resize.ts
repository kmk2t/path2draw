import { IDENTITY } from "../core/matrix.ts";
import type { Patch, ShapeId } from "../core/types.ts";
import {
  frameContains,
  scaledAround,
  selectedShapesIn,
  selectionBoxOfShapes,
  smallestFactor,
  thoseAlong,
  toolResizesWithTwoFingers,
  writeExisting,
} from "./frame.ts";
import type { ToolEnv } from "./tool.ts";

interface Point {
  readonly x: number;
  readonly y: number;
}

export interface ResizeByTwoFingers {
  /** Shows the shapes at the size for this many CSS pixels between the fingers */
  to(distance: number): void;
  /** Ends it, and writes the size when `write` is true */
  end(write: boolean): void;
}

/**
 * Starts to resize the selected shapes when both fingers are on their frame and the tool resizes
 * with two fingers. `distance` is the one between the fingers in CSS pixels, not 0.
 */
export function startResize(
  tool: unknown,
  env: ToolEnv,
  selected: readonly ShapeId[],
  distance: number,
  [p, q]: readonly [Point, Point],
): ResizeByTwoFingers | null {
  if (!toolResizesWithTwoFingers(tool)) return null;
  const scene = env.store.getScene();
  const shapes = selectedShapesIn(scene, { selection: () => selected });
  const unitsPerCssPx = env.unitsPerPixel?.() ?? 1;
  const box = selectionBoxOfShapes(shapes, unitsPerCssPx);
  if (!box || !frameContains(box, p.x, p.y) || !frameContains(box, q.x, q.y)) return null;
  env.select?.(shapes.map((shape) => shape.id));
  const along = thoseAlong(env.store.getScene(), shapes);
  const alongIds = along.map((shape) => shape.id);
  const all = [...shapes, ...along];
  const smallest = smallestFactor(box, unitsPerCssPx);
  let patches: Patch[] = [];
  return {
    to(now) {
      const factor = Math.max(smallest, now / distance);
      patches = all.map(({ id, transform }) => ({
        op: "update",
        id,
        props: {
          transform: scaledAround(transform ?? IDENTITY, factor, (p.x + q.x) / 2, (p.y + q.y) / 2),
        },
      }));
      env.setDraft(patches, alongIds);
    },
    end(write) {
      env.setDraft([]);
      if (write) writeExisting(env, all, patches);
    },
  };
}
