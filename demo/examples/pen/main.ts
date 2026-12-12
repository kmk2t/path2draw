import { draw, eraserTool, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
const color = document.querySelector<HTMLInputElement>("#color")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  color: color.value,
  lineWidth: 4,
  tool: penTool(), // draws in drawing.color and drawing.lineWidth
});

const tools = { pen: () => penTool(), eraser: () => eraserTool({ radius: 8 }) };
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
button("redo").addEventListener("click", () => drawing.redo());
button("clear").addEventListener("click", () => drawing.clear());

// Runs now and after every change: the buttons are disabled when they would do nothing.
drawing.watch(() => {
  button("undo").disabled = !drawing.canUndo;
  button("redo").disabled = !drawing.canRedo;
  button("clear").disabled = drawing.paths.length === 0;
});
