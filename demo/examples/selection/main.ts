import { draw, moveTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const color = document.querySelector<HTMLInputElement>("#color")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
let selected: Path2D | null = null;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  // Selects the shape that is pressed and drags it. frame: false leaves the outline to afterDraw.
  tool: moveTool({
    frame: false,
    onSelect(path) {
      // Show the color of the pressed shape in the picker
      if (path) color.value = drawing.get(path)?.style.fillStyle ?? color.value;
    },
  }),
  // Outline the selected shape. The context is in drawing coordinates.
  afterDraw(ctx) {
    // afterDraw first runs inside draw, before `drawing` has its value, so it reads `selected`
    const shape = selected && drawing.get(selected);
    if (!selected || !shape) return;
    const m = shape.transform; // where the shape is now; it follows a drag
    ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    ctx.strokeStyle = "#f60";
    ctx.lineWidth = (shape.style.lineWidth ?? 0) + 8;
    ctx.stroke(selected);
  },
});

// "select" fires when drawing.selected changes: by a press, drawing.select or a delete.
drawing.addEventListener("select", () => {
  selected = drawing.selected;
  button("delete").disabled = !drawing.selected;
});

// One undo step for each change of the color. Nothing is selected: nothing changes.
color.addEventListener("input", () => {
  if (drawing.selected) drawing.update(drawing.selected, { style: { fillStyle: color.value } });
});

function deleteSelected() {
  if (drawing.selected) drawing.remove(drawing.selected); // one undo step; nothing is selected now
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
    drawing.select(null); // nothing is written
  } else if ((event.key === "Delete" || event.key === "Backspace") && drawing.selected) {
    event.preventDefault();
    deleteSelected();
  }
});

drawing.add("M80 250H320V450H80Z", { fillStyle: "#3366cc" });
drawing.add((path) => path.arc(560, 380, 90, 0, Math.PI * 2), { fillStyle: "#33aa66" });
