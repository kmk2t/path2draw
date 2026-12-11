import { draw, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const color = document.querySelector<HTMLInputElement>("#color")!;
const width = document.querySelector<HTMLInputElement>("#width")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool(),
  color: color.value,
  lineWidth: Number(width.value),
});

color.addEventListener("input", () => {
  drawing.color = color.value;
});
width.addEventListener("input", () => {
  drawing.lineWidth = Number(width.value);
});
