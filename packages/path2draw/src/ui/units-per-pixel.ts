import type { Drawing } from "../index.ts";

export function unitsPerPixelOf(drawing: Drawing, canvas: HTMLCanvasElement): number {
  const box = canvas.getBoundingClientRect();
  if (!(box.width > 0)) return 0;
  const from = drawing.pointOf({ clientX: box.left, clientY: box.top });
  const to = drawing.pointOf({ clientX: box.right, clientY: box.bottom });
  return (to.x - from.x) / box.width;
}
