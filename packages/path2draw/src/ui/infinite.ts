import type { Drawing, DrawingData } from "../index.ts";
import type { Edges } from "./clear-room.ts";
import { drawnBox } from "./drawn.ts";

export const isInfiniteData = (data: DrawingData): boolean =>
  (data as { infinite?: unknown }).infinite === true;

export const isInfinite = (drawing: Pick<Drawing, "width">): boolean =>
  !Number.isFinite(drawing.width);

export function fitAll(drawing: Drawing, canvas: HTMLCanvasElement, room: Edges): void {
  const width = room.right - room.left;
  const height = room.bottom - room.top;
  const box = drawnBox(drawing.shapes);
  const nothingIsDrawn = box.x === 0 && box.y === 0 && box.width === 1 && box.height === 1;
  if (nothingIsDrawn || !(width > 0 && height > 0)) {
    drawing.changeCanvas({ reset: true });
    return;
  }
  const shown = () => {
    const view = canvas.getBoundingClientRect();
    const from = drawing.pointOf({ clientX: view.left, clientY: view.top });
    const to = drawing.pointOf({ clientX: view.right, clientY: view.bottom });
    return { from, unitsPerPixel: (to.x - from.x) / view.width };
  };
  const unitsPerPixelAtZoomOne = shown().unitsPerPixel * drawing.view.zoom;
  drawing.changeCanvas({
    zoom: unitsPerPixelAtZoomOne * Math.min(width / box.width, height / box.height),
  });
  const { from, unitsPerPixel } = shown();
  drawing.changeCanvas({
    scrollBy: {
      x: (box.x + box.width / 2 - from.x) / unitsPerPixel - (room.left + width / 2),
      y: (box.y + box.height / 2 - from.y) / unitsPerPixel - (room.top + height / 2),
    },
  });
}
