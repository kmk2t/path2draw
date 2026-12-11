import { draw, eraserTool, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  color: "#111",
  lineWidth: 4,
  tool: penTool(),
});

button("pen").addEventListener("click", () => {
  drawing.tool = penTool();
});
button("eraser").addEventListener("click", () => {
  drawing.tool = eraserTool({ radius: 8 });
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
