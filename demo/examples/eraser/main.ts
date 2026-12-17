import { draw, eraserTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
const radius = 12; // in drawing units: the same number for the tool and for the circle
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

// The drawing does not change when the pointer moves, so ask for the redraw.
canvas.addEventListener("pointermove", (event) => {
  pointer = drawing.pointOf(event);
  drawing.redraw();
});
canvas.addEventListener("pointerleave", () => {
  pointer = null;
  drawing.redraw();
});

// part: false removes every shape the eraser touches; part: true cuts only the touched piece of a line.
for (const part of [false, true]) {
  button(part ? "part" : "whole").addEventListener("click", () => {
    drawing.tool = eraserTool({ radius, part });
    button("whole").setAttribute("aria-pressed", String(!part));
    button("part").setAttribute("aria-pressed", String(part));
  });
}
button("undo").addEventListener("click", () => drawing.undo());
const sync = () => {
  button("undo").disabled = !drawing.canUndo;
};
sync();
drawing.onChange(sync);

drawing.update([
  {
    id: "line",
    d: "M100 150L700 150",
    style: { strokeStyle: "#111", lineWidth: 6, lineCap: "round" },
  },
  {
    id: "curve",
    d: "M100 300C250 200 450 400 700 300",
    style: { strokeStyle: "#e03131", lineWidth: 6 },
  },
  {
    id: "box",
    d: "M100 450H300V540H100Z",
    style: { fillStyle: "#74c0fc", strokeStyle: "#1c7ed6", lineWidth: 5 },
  },
  {
    id: "circle",
    d: (path) => path.arc(550, 490, 60, 0, Math.PI * 2),
    style: { strokeStyle: "#111", lineWidth: 6 },
  },
]);
