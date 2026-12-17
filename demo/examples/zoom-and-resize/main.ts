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
drawing.update([
  {
    id: "box",
    d: "M60 50H200V170H60Z",
    style: { fillStyle: "#74c0fc", strokeStyle: "#1c7ed6", lineWidth: 4 },
  },
]);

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

// Your own buttons change the zoom with changeCanvas, from 1 (the whole drawing) to 8.
button("zoom-in").addEventListener("click", () => {
  drawing.changeCanvas({ zoom: drawing.view.zoom * 1.25 });
});
button("zoom-out").addEventListener("click", () => {
  drawing.changeCanvas({ zoom: drawing.view.zoom / 1.25 });
});
button("reset").addEventListener("click", () => {
  drawing.changeCanvas({ zoom: 1 });
});
button("undo").addEventListener("click", () => drawing.undo());

// onChange runs after every change: change.view is true when the view moved, by a pinch too.
const sync = () => {
  button("reset").textContent = `${Math.round(drawing.view.zoom * 100)}%`;
  button("zoom-out").disabled = drawing.view.zoom <= 1;
  button("undo").disabled = !drawing.canUndo;
};
sync();
drawing.onChange(sync);
