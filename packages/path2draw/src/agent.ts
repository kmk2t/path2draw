/**
 * Tools for an AI agent to read and change a drawing, with `registerDrawingTools`: registered with
 * WebMCP when the browser has it, and callable from your own code in every browser.
 *
 * @remarks
 * `registerDrawingTools(drawing)` takes a drawing of `path2draw` (or `app.drawing` of
 * `path2draw/ui`), registers its tools with WebMCP, and returns them with `list`, `call` and
 * `dispose`. Nothing is registered until you call it.
 *
 * It is an entry of the same package as `path2draw`, so there is nothing more to install, and a
 * page that does not import it carries none of it.
 *
 * @packageDocumentation
 */

import { registerDrawingTools } from "./agent/register.ts";
import type * as Public from "./publicInterface.ts";

export type {
  DrawingToolInfo,
  DrawingTools,
  DrawingToolsSurface,
  RegisterDrawingToolsOptions,
} from "./publicInterface.ts";

export { registerDrawingTools };

registerDrawingTools satisfies typeof Public.registerDrawingTools;
