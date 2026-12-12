import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const status = document.querySelector<HTMLElement>("#status")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool({ lineWidth: 4 }),
});

// Real <button>s can be reached and pressed with the keyboard without more code.
button("undo").addEventListener("click", () => drawing.undo());
button("redo").addEventListener("click", () => drawing.redo());
button("clear").addEventListener("click", () => drawing.clear());

// Say in text what the canvas shows only as pixels. A screen reader reads the status when it changes.
drawing.watch(() => {
  button("undo").disabled = !drawing.canUndo;
  button("redo").disabled = !drawing.canRedo;
  button("clear").disabled = drawing.paths.length === 0;
  if (drawing.active) return; // not while a stroke is being drawn
  const count = drawing.paths.length;
  status.textContent = count === 0 ? "The drawing is empty." : `Shapes in the drawing: ${count}.`;
});
