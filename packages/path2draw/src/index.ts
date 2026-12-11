/**
 * Drawing on your own `<canvas>`, with `draw` and the tools, undo, saving and export.
 * Every shape is a standard `Path2D`.
 *
 * `draw(canvas, options)` returns the drawing. `penTool`, `lineTool`, `polylineTool`,
 * `shapeTool`, `eraserTool`, `moveTool` and `editTool` make the tools you assign to
 * `drawing.tool`. No type has to be imported to use them. The whole drawing app is in
 * `path2draw/ui`.
 *
 * @packageDocumentation
 */

import { isValidationError, ValidationError } from "./core/result.ts";
import { draw } from "./pointer/attach.ts";
import { editTool } from "./pointer/edit.ts";
import { eraserTool } from "./pointer/eraser.ts";
import { lineTool } from "./pointer/line.ts";
import { moveTool } from "./pointer/move.ts";
import { penTool } from "./pointer/pen.ts";
import { polylineTool } from "./pointer/polyline.ts";
import { shapeTool } from "./pointer/shape-tool.ts";
import { zoomGestures } from "./pointer/zoom.ts";
import type * as Public from "./publicInterface.ts";

export type {
  Drawing,
  DrawingData,
  DrawOptions,
  EditToolOptions,
  EraserToolOptions,
  LineToolOptions,
  MoveToolOptions,
  PathInfo,
  PathStyle,
  PathUpdate,
  PenToolOptions,
  ShapeInput,
  ShapeToolOptions,
  ToBlobOptions,
  Tool,
  ToSVGOptions,
  ValidationIssue,
  ZoomGestures,
  ZoomGesturesOptions,
} from "./publicInterface.ts";

export {
  draw,
  editTool,
  eraserTool,
  isValidationError,
  lineTool,
  moveTool,
  penTool,
  polylineTool,
  shapeTool,
  ValidationError,
  zoomGestures,
};

draw satisfies typeof Public.draw;
editTool satisfies typeof Public.editTool;
eraserTool satisfies typeof Public.eraserTool;
isValidationError satisfies typeof Public.isValidationError;
lineTool satisfies typeof Public.lineTool;
moveTool satisfies typeof Public.moveTool;
penTool satisfies typeof Public.penTool;
polylineTool satisfies typeof Public.polylineTool;
shapeTool satisfies typeof Public.shapeTool;
ValidationError satisfies typeof Public.ValidationError;
zoomGestures satisfies typeof Public.zoomGestures;
