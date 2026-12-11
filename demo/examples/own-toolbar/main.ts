import { draw, eraserTool, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const color = document.querySelector<HTMLInputElement>("#color")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;

// The drawing gets the size of the canvas on the page. color and lineWidth are for the next line.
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
button("clear").addEventListener("click", () => drawing.clear()); // one undo step

// watch runs now and after every change: the buttons follow the drawing.
drawing.watch(() => {
  button("undo").disabled = !drawing.canUndo;
  button("clear").disabled = drawing.paths.length === 0;
});
