import type { Drawing, DrawingData } from "../index.ts";
import { drawnBox } from "./drawn.ts";

export const isInfiniteData = (data: DrawingData): boolean =>
  (data as { infinite?: unknown }).infinite === true;

export const isInfinite = (drawing: Pick<Drawing, "width">): boolean =>
  !Number.isFinite(drawing.width);

export function fitAll(drawing: Drawing, canvas: HTMLCanvasElement): void {
  const room = canvas.getBoundingClientRect();
  const box = drawnBox(drawing.shapes);
  const nothingIsDrawn = box.x === 0 && box.y === 0 && box.width === 1 && box.height === 1;
  if (nothingIsDrawn || !(room.width > 0 && room.height > 0)) {
    drawing.changeCanvas({ reset: true });
    return;
  }
  const now = {
    from: drawing.pointOf({ clientX: room.left, clientY: room.top }),
    to: drawing.pointOf({ clientX: room.right, clientY: room.bottom }),
  };
  const unitsAcrossAtZoomOne = (now.to.x - now.from.x) * drawing.view.zoom;
  const unitsDownAtZoomOne = (now.to.y - now.from.y) * drawing.view.zoom;
  drawing.changeCanvas({
    zoom: Math.min(unitsAcrossAtZoomOne / box.width, unitsDownAtZoomOne / box.height),
  });
  const from = drawing.pointOf({ clientX: room.left, clientY: room.top });
  const to = drawing.pointOf({ clientX: room.right, clientY: room.bottom });
  const unitsPerPixelX = (to.x - from.x) / room.width;
  const unitsPerPixelY = (to.y - from.y) / room.height;
  const middleOfTheBox = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  drawing.changeCanvas({
    scrollBy: {
      x: (middleOfTheBox.x - (from.x + to.x) / 2) / unitsPerPixelX,
      y: (middleOfTheBox.y - (from.y + to.y) / 2) / unitsPerPixelY,
    },
  });
}
