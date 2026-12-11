import { draw, penTool, zoomGestures } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool({ lineWidth: 4 }),
  zoom: zoomGestures(),
});

document.querySelector("#zoom-in")!.addEventListener("click", () => {
  drawing.zoom *= 1.25;
});
document.querySelector("#fit")!.addEventListener("click", () => {
  drawing.zoom = 1;
});
