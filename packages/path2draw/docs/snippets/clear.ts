import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const clearButton = document.querySelector<HTMLButtonElement>("#clear")!;
const hint = document.querySelector<HTMLElement>("#hint")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool(),
});

clearButton.addEventListener("click", () => drawing.clear()); // one undo step

drawing.watch(() => {
  const empty = drawing.paths.length === 0;
  clearButton.disabled = empty; // nothing to clear
  hint.hidden = !empty; // "Draw here", until the first stroke
});
