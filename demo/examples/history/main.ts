import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
const hint = document.querySelector<HTMLElement>("#hint")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool({ lineWidth: 4 }),
});

button("undo").addEventListener("click", () => drawing.undo());
button("redo").addEventListener("click", () => drawing.redo());
// remove is one undo step: undo() brings everything back.
button("clear").addEventListener("click", () => {
  drawing.remove(drawing.shapes.map((shape) => shape.id));
});

// Leave the keys alone while the user types in a field: there they undo the typing.
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

document.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || isTyping(event.target)) return;
  const key = event.key.toLowerCase();
  if (key !== "z" && key !== "y") return;
  event.preventDefault();
  // Ctrl+Z or Cmd+Z: undo. With Shift, or Ctrl+Y: redo.
  if (key === "y" || event.shiftKey) drawing.redo();
  else drawing.undo();
});

// Run once now and after every change, so the buttons and the hint are right from the start.
const sync = () => {
  const empty = drawing.shapes.length === 0;
  button("undo").disabled = !drawing.canUndo;
  button("redo").disabled = !drawing.canRedo;
  button("clear").disabled = empty;
  hint.hidden = !empty; // "Draw here", until the first stroke
};
sync();
drawing.onChange(sync);
