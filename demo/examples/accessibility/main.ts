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
button("clear").addEventListener("click", () => {
  drawing.remove(drawing.shapes.map((shape) => shape.id));
});

// Say in text what the canvas shows only as pixels. A screen reader reads the status when it changes.
const sync = () => {
  button("undo").disabled = !drawing.canUndo;
  button("redo").disabled = !drawing.canRedo;
  button("clear").disabled = drawing.shapes.length === 0;
  const count = drawing.shapes.length;
  status.textContent = count === 0 ? "The drawing is empty." : `Shapes in the drawing: ${count}.`;
};
sync();
// onChange runs after each change, not while a stroke is being drawn.
drawing.onChange(sync);
