import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool(),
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
