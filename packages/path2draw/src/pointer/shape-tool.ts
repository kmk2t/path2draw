import { rectTool } from "./rect.ts";
import { ellipseTool, roundRectTool, type ShapeToolOptions } from "./shapes.ts";
import type { Tool } from "./tool.ts";

const SHAPES = { rect: rectTool, roundRect: roundRectTool, ellipse: ellipseTool };

export function shapeTool(options: ShapeToolOptions = {}): Tool {
  const { shape = "rect", ...rest } = options;
  if (!Object.hasOwn(SHAPES, shape)) {
    throw new TypeError(`shapeTool: shape must be "rect", "roundRect" or "ellipse"`);
  }
  return SHAPES[shape](rest);
}
