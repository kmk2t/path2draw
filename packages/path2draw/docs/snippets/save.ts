import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const saved = localStorage.getItem("drawing");

// Start from what the last visit saved. On the first visit, start blank.
const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  data: saved === null ? undefined : JSON.parse(saved),
  tool: penTool({ strokeStyle: "#111", lineWidth: 4 }),
});

// Save after every change. JSON.stringify calls drawing.toJSON().
drawing.addEventListener("change", () => {
  if (drawing.active) return; // a stroke is still being drawn: it is saved when it ends
  localStorage.setItem("drawing", JSON.stringify(drawing));
});
