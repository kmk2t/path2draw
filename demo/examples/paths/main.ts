import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
const status = document.querySelector<HTMLElement>("#status")!;

const drawing = draw(canvas, { width: 800, height: 600, background: "#fff", tool: penTool() });

// Add a shape. The argument is SVG path data (a string) or a function that draws on a CanvasPath.
// add returns the Path2D it created: the handle of the shape, for get, update and remove.
drawing.add("M100 100L420 100L260 420Z", { fillStyle: "#36c" });
drawing.add((path) => path.arc(260, 220, 100, 0, Math.PI * 2), {
  strokeStyle: "#c33",
  lineWidth: 6,
});
// drawing.paths lists every shape, bottom to top.

// More shapes, each in a new place
const place = () => 450 + (drawing.paths.length % 5) * 50;
button("add-triangle").addEventListener("click", () => {
  const x = place();
  drawing.add(`M${x} 60L${x + 120} 60L${x + 60} 160Z`, { fillStyle: "#2f9e44" });
});
button("add-circle").addEventListener("click", () => {
  const x = place();
  drawing.add((path) => path.arc(x, 400, 50, 0, Math.PI * 2), {
    strokeStyle: "#e8590c",
    lineWidth: 6,
  });
});
button("clear").addEventListener("click", () => drawing.clear()); // one undo step
button("undo").addEventListener("click", () => drawing.undo());

// Find a shape under the pointer and remove it: the Path2D is the handle.
canvas.addEventListener("dblclick", (event) => {
  const { x, y } = drawing.pointOf(event); // a DOMPoint in drawing coordinates
  const hit = drawing.pathAt(x, y); // the topmost Path2D there, or undefined
  if (hit) drawing.remove(hit); // true; one undo step
});

// A Path2D is the outline only. Ask the drawing how the shape is painted and where it is now.
drawing.watch(() => {
  const top = drawing.paths.at(-1);
  const info = top && drawing.get(top);
  status.textContent = info
    ? `${drawing.paths.length} shapes. The top one: style ${JSON.stringify(info.style)}, moved by ${info.transform.e}, ${info.transform.f}.`
    : "No shapes.";
  button("undo").disabled = !drawing.canUndo;
  button("clear").disabled = drawing.paths.length === 0;
});
