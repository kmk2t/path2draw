import { type Drawing, draw, moveTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const color = document.querySelector<HTMLInputElement>("#color")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
// afterDraw first runs inside draw, before `drawing` has its value: `shown` gets it after.
let shown: Drawing | undefined;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  // Selects the shape that is pressed and drags it. frame: false leaves the outline to afterDraw.
  tool: moveTool({ frame: false }),
  // Outline the selected shape. The context is in drawing coordinates.
  afterDraw(ctx) {
    for (const shape of shown?.selection.shapes ?? []) {
      ctx.save();
      if (shape.transform) ctx.transform(...shape.transform); // where the shape is now
      ctx.strokeStyle = "#f60";
      ctx.lineWidth = (shape.style.lineWidth ?? 0) + 8;
      ctx.stroke(new Path2D(shape.d));
      ctx.restore();
    }
  },
});
shown = drawing;

// onChange tells when the selection changes: by a press, drawing.select or a delete.
drawing.onChange((change) => {
  if (!change.selection) return;
  const [shape] = drawing.selection.shapes;
  if (shape) color.value = shape.style.fillStyle ?? color.value;
  button("delete").disabled = !shape;
});

// One undo step for each change of the color. Nothing is selected: nothing changes.
color.addEventListener("input", () => {
  drawing.update(drawing.selection.ids.map((id) => ({ id, style: { fillStyle: color.value } })));
});

function deleteSelected() {
  drawing.remove(drawing.selection.ids); // one undo step; nothing is selected now
}
button("delete").addEventListener("click", deleteSelected);
button("undo").addEventListener("click", () => drawing.undo());

// Leave the keys alone while the user types in a field: there they edit the text.
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

document.addEventListener("keydown", (event) => {
  if (isTyping(event.target)) return;
  if (event.key === "Escape") {
    drawing.select([]); // nothing is written
  } else if (
    (event.key === "Delete" || event.key === "Backspace") &&
    drawing.selection.ids.length
  ) {
    event.preventDefault();
    deleteSelected();
  }
});

drawing.update([
  { id: "square", d: "M80 250H320V450H80Z", style: { fillStyle: "#3366cc" } },
  {
    id: "circle",
    d: (path) => path.arc(560, 380, 90, 0, Math.PI * 2),
    style: { fillStyle: "#33aa66" },
  },
]);
