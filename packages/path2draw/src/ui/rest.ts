/**
 * The part of the app that a page does not need to show it: the tools other than the pen,
 * the colors, the list of shapes, the settings and the bar of the selection. The app loads
 * this file with `import()` when it is on the screen (`later.ts`).
 */

export { imageShape, moveTool, polylineTool, shapeTool, textTool } from "../index.ts";
export { partEraserTool } from "../pointer/part-eraser.ts";
export { startResize } from "../pointer/two-finger-resize.ts";
export { wholeEraserTool } from "../pointer/whole-eraser.ts";
export { mountRest } from "./mount-rest.ts";
export { editToolOfTheApp, selectToolOfTheApp } from "./select-tools.ts";
