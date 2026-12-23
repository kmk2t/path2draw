import { canvasOf } from "../pointer/internals.ts";
import type { Drawing } from "../publicInterface.ts";

export function checkDrawing(owner: string, drawing: Drawing): void {
  const isDrawing = typeof drawing === "object" && drawing !== null && canvasOf(drawing);
  if (!isDrawing) throw new TypeError(`${owner}: pass a drawing of draw(), or app.drawing`);
}
