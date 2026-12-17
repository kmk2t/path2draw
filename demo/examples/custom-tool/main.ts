import { draw } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const undo = document.querySelector<HTMLButtonElement>("#undo")!;
const drawing = draw(canvas, { width: 800, height: 600, background: "#fff" });

// Drag to draw a circle around the press point.
const style = { strokeStyle: "#1c7ed6", lineWidth: 4 };
let start: DOMPoint | null = null;

// A shape can be a function that draws on a path. pointOf turns a pointer event into drawing units.
const circleTo = (from: DOMPoint, event: PointerEvent) => (path: CanvasPath) => {
  const { x, y } = drawing.pointOf(event);
  path.arc(from.x, from.y, Math.hypot(x - from.x, y - from.y), 0, Math.PI * 2);
};

canvas.addEventListener("pointerdown", (event) => {
  start = drawing.pointOf(event);
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (start) drawing.preview({ d: circleTo(start, event), style }); // shown, not yet in the drawing
});
canvas.addEventListener("pointerup", (event) => {
  if (!start) return;
  drawing.preview(null);
  // A new id adds the shape, as one undo step.
  drawing.update([{ id: crypto.randomUUID(), d: circleTo(start, event), style }]);
  start = null;
});

undo.addEventListener("click", () => drawing.undo());
const sync = () => {
  undo.disabled = !drawing.canUndo;
};
sync();
drawing.onChange(sync);
