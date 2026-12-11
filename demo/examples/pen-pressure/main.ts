import { draw } from "path2draw";
import { getStroke } from "perfect-freehand";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
// No built-in tool: this page handles the pointer itself.
const drawing = draw(canvas, { width: 800, height: 600, background: "#fff" });

const style = { fillStyle: "#111" }; // the stroke is a filled outline, not a line
let points: number[][] | null = null;
let fromPen = false;

const pointOf = (event: PointerEvent) => {
  const { x, y } = drawing.pointOf(event);
  return [x, y, event.pressure];
};

// The outline perfect-freehand makes for the points, as a function that draws it.
const outline = (input: number[][], last: boolean) => (path: CanvasPath) => {
  // A mouse and most fingers report no real pressure: let perfect-freehand make it up from the speed.
  const options = { size: 16, simulatePressure: !fromPen, last };
  const stroke = getStroke(input, options) as [x: number, y: number][];
  for (const [x, y] of stroke) path.lineTo(x, y); // the first lineTo starts the path
  path.closePath();
};

canvas.addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  fromPen = event.pointerType === "pen";
  points = [pointOf(event)];
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (!points) return;
  points.push(pointOf(event));
  drawing.preview(outline(points, false), style); // shown, not yet in the drawing
});
canvas.addEventListener("pointerup", () => {
  if (!points) return;
  drawing.add(outline(points, true), style); // one shape, one undo step; clears the preview
  points = null;
});
canvas.addEventListener("pointercancel", () => {
  points = null;
  drawing.preview(null);
});

button("undo").addEventListener("click", () => drawing.undo());
button("clear").addEventListener("click", () => drawing.clear());
