import { linesData } from "./points.ts";
import { dragShape, type ShapeToolOptions } from "./shapes.ts";
import type { Tool } from "./tool.ts";

/**
 * Adds a rectangle with the press point and the release point as opposite corners.
 * Without options it draws the outline in `drawing.color` and `drawing.lineWidth`, read when each
 * rectangle starts. Hold Shift for a square.
 */
export function rectTool(options: ShapeToolOptions = {}): Tool {
  return dragShape(options, (x0, y0, x1, y1, paths) =>
    linesData({ paths }, [x0, y0, x1, y0, x1, y1, x0, y1], true),
  );
}
