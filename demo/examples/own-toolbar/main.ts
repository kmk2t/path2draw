import { draw, eraserTool, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const color = document.querySelector<HTMLInputElement>("#color")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;

// Without width and height, the drawing is an infinite canvas: one drawing unit per CSS pixel,
// and a resized canvas shows more or less of it. color and lineWidth are for the next line.
const drawing = draw(canvas, {
  tool: penTool(),
  color: color.value,
  lineWidth: 4,
  background: "#fff",
});

const tools = { pen: penTool, eraser: eraserTool };
for (const [id, makeTool] of Object.entries(tools)) {
  button(id).addEventListener("click", () => {
    drawing.tool = makeTool();
    for (const other of Object.keys(tools)) {
      button(other).setAttribute("aria-pressed", String(other === id));
    }
  });
}

color.addEventListener("input", () => {
  drawing.color = color.value;
});
button("undo").addEventListener("click", () => drawing.undo());
// remove takes the ids of the shapes, and is one undo step.
button("clear").addEventListener("click", () => {
  drawing.remove(drawing.shapes.map((shape) => shape.id));
});

// Run now and after every change: the buttons follow the drawing.
const sync = () => {
  button("undo").disabled = !drawing.canUndo;
  button("clear").disabled = drawing.shapes.length === 0;
};
sync();
drawing.onChange(sync);
