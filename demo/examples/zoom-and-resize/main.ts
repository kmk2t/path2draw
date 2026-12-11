import { draw, moveTool, penTool, zoomGestures } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;

// zoomGestures(): pinch, Ctrl/⌘ + wheel and two-finger scrolling. The zoom is only the view.
const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool({ lineWidth: 4 }),
  zoom: zoomGestures(),
});
drawing.add("M60 50H200V170H60Z", { fillStyle: "#74c0fc", strokeStyle: "#1c7ed6", lineWidth: 4 });

// The Move tool: press a shape to select it, drag a corner handle to resize it.
const tools = { pen: () => penTool({ lineWidth: 4 }), move: () => moveTool() };
for (const [id, makeTool] of Object.entries(tools)) {
  button(id).addEventListener("click", () => {
    drawing.tool = makeTool();
    for (const other of Object.keys(tools)) {
      button(other).setAttribute("aria-pressed", String(other === id));
    }
  });
}

// Your own buttons set drawing.zoom, from 1 (the whole drawing) to 8.
button("zoom-in").addEventListener("click", () => {
  drawing.zoom *= 1.25;
});
button("zoom-out").addEventListener("click", () => {
  drawing.zoom /= 1.25;
});
button("reset").addEventListener("click", () => {
  drawing.zoom = 1;
});
button("undo").addEventListener("click", () => drawing.undo());

// "zoom" fires after every change of the view, a pinch too. watch runs after every change.
drawing.addEventListener("zoom", () => {
  button("reset").textContent = `${Math.round(drawing.zoom * 100)}%`;
  button("zoom-out").disabled = drawing.zoom <= 1;
});
drawing.watch(() => {
  button("undo").disabled = !drawing.canUndo;
});
button("zoom-out").disabled = true;
