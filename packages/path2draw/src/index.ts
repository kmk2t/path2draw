/**
 * Drawing on your own `<canvas>`, with `draw` and the tools, undo, saving and export.
 * Every shape is SVG path data with an id you can keep.
 *
 * @remarks
 * `draw(canvas, options)` returns the drawing. `penTool`, `lineTool`, `polylineTool`,
 * `shapeTool`, `textTool`, `eraserTool`, `moveTool` and `editTool` make the tools you assign to
 * `drawing.tool`. No type has to be imported to use them. The whole drawing app is in
 * `path2draw/ui`.
 *
 * `draw` returns the drawing, an object with everything below: the tool and the color, the history
 * (undo, redo), the shapes (`shapes`, `getByIds`, `update`, `remove`, `duplicate`),
 * the selection (`selection`, `select`), the view (`view`, `changeCanvas`), `onChange`, and export (SVG, PNG and saved data).
 * `alignShapes` lines shapes up, and `shapeAt` finds the shape at a point. Errors for invalid path data, a style or saved data are a
 * `ValidationError`.
 *
 * Browsers. The tests run in current Chromium, Firefox and WebKit (through Playwright) on every
 * change: all of them in Chromium, and the tests of pointer input, the size of the canvas and the
 * UI (focus, keyboard, CSS, accessibility) in Firefox and WebKit too. The oldest versions with
 * everything the library needs are Chrome 115, Edge 115, Firefox 94 and Safari 15.4 (iOS 15.4), from
 * MDN's compatibility data and the source of Chromium, not from tests on them. What a drawing
 * computes runs in WebAssembly, which is in the script: there is no other file to serve, but a page
 * with a Content Security Policy needs `'wasm-unsafe-eval'` in its `script-src`. The package is ES2023 code, not transpiled for
 * older browsers. Where the browser has them, `PointerEvent.getCoalescedEvents()` gives a line
 * every point between two frames (Safari from 18.2), and `OffscreenCanvas` is used for `toBlob`
 * and hit testing. The tests send pen and touch events in desktop browsers, so try your page on
 * the devices you support.
 *
 * Drawing needs a browser (`Path2D`, `PointerEvent`, `ResizeObserver`, `canvas`). A server checks
 * the drawings it receives with the JSON Schema of `path2draw/schema/drawing/v2`, which needs no
 * DOM. Importing `path2draw` or `path2draw/ui` at module top level does not touch
 * browser globals, so SSR frameworks can import them safely as long as `draw`, `mountDrawingApp`
 * and `openDrawingAppDialog` are only called on the client.
 *
 * @packageDocumentation
 */

import { imageShape } from "./canvas/image-shape.ts";
import { isValidationError, ValidationError } from "./core/result.ts";
import { alignShapes } from "./pointer/align.ts";
import { draw } from "./pointer/attach.ts";
import { editTool } from "./pointer/edit.ts";
import { eraserTool } from "./pointer/eraser.ts";
import { lineTool } from "./pointer/line.ts";
import { moveTool } from "./pointer/move.ts";
import { penTool } from "./pointer/pen.ts";
import { polylineTool } from "./pointer/polyline.ts";
import { shapeAt } from "./pointer/shape-at.ts";
import { shapeTool } from "./pointer/shape-tool.ts";
import { textTool } from "./pointer/text.ts";
import { zoomGestures } from "./pointer/zoom.ts";
import type * as Public from "./publicInterface.ts";

export type {
  CanvasChange,
  CanvasView,
  Drawing,
  DrawingChange,
  DrawingData,
  DrawOptions,
  EditToolOptions,
  EraserToolOptions,
  LineToolOptions,
  MoveToolOptions,
  PathStyle,
  PenToolOptions,
  ShapeAlignment,
  ShapeChanges,
  ShapeData,
  ShapeDraft,
  ShapeFilter,
  ShapeImage,
  ShapeMotion,
  ShapeProps,
  ShapeSelection,
  ShapeText,
  ShapeToolOptions,
  ShapeUpdate,
  TextToolOptions,
  ToBlobOptions,
  Tool,
  ToSVGOptions,
  ValidationIssue,
  ZoomGestures,
  ZoomGesturesOptions,
} from "./publicInterface.ts";

export {
  alignShapes,
  draw,
  editTool,
  eraserTool,
  imageShape,
  isValidationError,
  lineTool,
  moveTool,
  penTool,
  polylineTool,
  shapeAt,
  shapeTool,
  textTool,
  ValidationError,
  zoomGestures,
};

alignShapes satisfies typeof Public.alignShapes;
draw satisfies typeof Public.draw;
editTool satisfies typeof Public.editTool;
eraserTool satisfies typeof Public.eraserTool;
imageShape satisfies typeof Public.imageShape;
isValidationError satisfies typeof Public.isValidationError;
lineTool satisfies typeof Public.lineTool;
moveTool satisfies typeof Public.moveTool;
penTool satisfies typeof Public.penTool;
polylineTool satisfies typeof Public.polylineTool;
shapeAt satisfies typeof Public.shapeAt;
shapeTool satisfies typeof Public.shapeTool;
textTool satisfies typeof Public.textTool;
ValidationError satisfies typeof Public.ValidationError;
zoomGestures satisfies typeof Public.zoomGestures;
