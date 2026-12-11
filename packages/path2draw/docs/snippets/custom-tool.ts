import { draw } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, { width: 800, height: 600, background: "#fff" });

// Drag to draw a circle around the press point.
const style = { strokeStyle: "#111", lineWidth: 2 };
let start: DOMPoint | null = null;

const circleTo = (from: DOMPoint, event: PointerEvent) => (path: CanvasPath) => {
  const { x, y } = drawing.pointOf(event);
  path.arc(from.x, from.y, Math.hypot(x - from.x, y - from.y), 0, Math.PI * 2);
};

canvas.addEventListener("pointerdown", (event) => {
  start = drawing.pointOf(event);
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (start) drawing.preview(circleTo(start, event), style); // shown, not yet in the drawing
});
canvas.addEventListener("pointerup", (event) => {
  if (!start) return;
  drawing.add(circleTo(start, event), style); // one undo step; clears the preview
  start = null;
});
