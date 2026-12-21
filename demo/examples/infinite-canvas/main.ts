import { draw, eraserTool, penTool, zoomGestures } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;

// No width and height: an infinite canvas. It starts with (0, 0) at the top left, one drawing unit
// per CSS pixel. The wheel and two fingers scroll it in every direction, and Ctrl/⌘ + wheel or a
// pinch zooms it from 10% to 800%. A resized canvas shows more or less of it, at the same scale.
const drawing = draw(canvas, {
  background: "#fff",
  lineWidth: 4,
  tool: penTool(),
  zoom: zoomGestures(),
});

const tools = { pen: () => penTool(), eraser: () => eraserTool({ radius: 8 }) };
for (const [id, makeTool] of Object.entries(tools)) {
  button(id).addEventListener("click", () => {
    drawing.tool = makeTool();
    for (const other of Object.keys(tools)) {
      button(other).setAttribute("aria-pressed", String(other === id));
    }
  });
}

button("zoom-in").addEventListener("click", () => {
  drawing.changeCanvas({ zoom: drawing.view.zoom * 1.25 });
});
button("zoom-out").addEventListener("click", () => {
  drawing.changeCanvas({ zoom: drawing.view.zoom / 1.25 });
});
// reset: zoom 1, with (0, 0) at the top left again.
button("reset").addEventListener("click", () => {
  drawing.changeCanvas({ reset: true });
});
button("undo").addEventListener("click", () => drawing.undo());

// The image is what is drawn, with a margin: an infinite canvas has no size of its own.
button("png").addEventListener("click", async () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await drawing.toBlob({ scale: 2 }));
  link.download = "drawing.png";
  link.click();
  // some browsers read the file after click() returns
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

const sync = () => {
  button("reset").textContent = `${Math.round(drawing.view.zoom * 100)}%`;
  button("zoom-out").disabled = drawing.view.zoom <= 0.1;
  button("zoom-in").disabled = drawing.view.zoom >= drawing.view.maxZoom;
  button("undo").disabled = !drawing.canUndo;
  button("png").disabled = drawing.shapes.length === 0;
};
sync();
drawing.onChange(sync);
