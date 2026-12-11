import { draw, eraserTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const radius = 12; // in drawing units, the same number for the tool and for the circle
let pointer: DOMPoint | null = null;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: eraserTool({ radius }),
  // Runs after every redraw. The context is in drawing coordinates.
  afterDraw(ctx) {
    if (!pointer) return;
    ctx.beginPath();
    ctx.arc(pointer.x, pointer.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = "#888";
    ctx.lineWidth = 1;
    ctx.stroke();
  },
});

canvas.addEventListener("pointermove", (event) => {
  pointer = drawing.pointOf(event);
  drawing.redraw(); // the drawing did not change, so ask for the redraw
});
canvas.addEventListener("pointerleave", () => {
  pointer = null;
  drawing.redraw();
});

drawing.add("M100 300L700 300", { strokeStyle: "#111", lineWidth: 6 });
