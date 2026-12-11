import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const status = document.querySelector<HTMLElement>("#status")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool(),
});

// Say in text what the canvas shows only as pixels. A screen reader reads the status when it changes.
drawing.watch(() => {
  if (drawing.active) return; // not while a stroke is being drawn
  const count = drawing.paths.length;
  status.textContent = count === 0 ? "The drawing is empty." : `Shapes in the drawing: ${count}.`;
});
