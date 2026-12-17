import { draw, penTool, shapeAt } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
const status = document.querySelector<HTMLElement>("#status")!;

const drawing = draw(canvas, { width: 800, height: 600, background: "#fff", tool: penTool() });

// Add shapes. d is SVG path data (a string) or a function that draws on a CanvasPath.
// You choose the id: it is how you change, select or remove the shape later.
drawing.update([
  { id: "triangle", d: "M100 100L420 100L260 420Z", style: { fillStyle: "#36c" } },
  {
    id: "circle",
    d: (path) => path.arc(260, 220, 100, 0, Math.PI * 2),
    style: { strokeStyle: "#c33", lineWidth: 6 },
  },
]);
// drawing.shapes lists every shape as plain data, bottom to top.

const place = () => 450 + (drawing.shapes.length % 5) * 50;
button("add-triangle").addEventListener("click", () => {
  const x = place();
  drawing.update([
    {
      id: crypto.randomUUID(),
      d: `M${x} 60L${x + 120} 60L${x + 60} 160Z`,
      style: { fillStyle: "#2f9e44" },
    },
  ]);
});
button("add-circle").addEventListener("click", () => {
  const x = place();
  drawing.update([
    {
      id: crypto.randomUUID(),
      d: (path) => path.arc(x, 400, 50, 0, Math.PI * 2),
      style: { strokeStyle: "#e8590c", lineWidth: 6 },
    },
  ]);
});
// remove takes ids, and is one undo step for all of them.
button("clear").addEventListener("click", () => {
  drawing.remove(drawing.shapes.map((shape) => shape.id));
});
button("undo").addEventListener("click", () => drawing.undo());

// Find the shape under the pointer and remove it by its id.
canvas.addEventListener("dblclick", (event) => {
  const { x, y } = drawing.pointOf(event); // a DOMPoint in drawing coordinates
  const hit = shapeAt(drawing.shapes, x, y); // the topmost shape there, or undefined
  if (hit) drawing.remove([hit.id]); // one undo step
});

// A shape is plain data: its path data, its style and where it was moved (transform).
const sync = () => {
  const top = drawing.shapes.at(-1);
  const [, , , , e = 0, f = 0] = top?.transform ?? [];
  status.textContent = top
    ? `${drawing.shapes.length} shapes. The top one: style ${JSON.stringify(top.style)}, moved by ${e}, ${f}.`
    : "No shapes.";
  button("undo").disabled = !drawing.canUndo;
  button("clear").disabled = drawing.shapes.length === 0;
};
sync();
drawing.onChange(sync);
