import type { EraserToolOptions } from "../publicInterface.ts";
import { partEraserTool } from "./part-eraser.ts";
import { checkOptionalBoolean, checkOptionalNumberOrFunction, type Tool } from "./tool.ts";
import { wholeEraserTool } from "./whole-eraser.ts";

export type { EraserToolOptions };

export function eraserTool(options: EraserToolOptions = {}): Tool {
  checkOptionalBoolean("eraserTool", "part", options.part);
  checkOptionalNumberOrFunction("eraserTool", "radius", options.radius, true);
  return options.part ? partEraserTool(options) : wholeEraserTool(options);
}
