import { draw, eraserTool, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;

// draw() itself sets touch-action: none on the canvas, stops its context menu, follows one pointer
// and sizes the bitmap for the pixel ratio of the screen.
const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool({ lineWidth: 4 }),
});

// A finger covers more than a mouse: the eraser reaches farther for touch.
const tools = {
  pen: () => penTool({ lineWidth: 4 }),
  eraser: () => eraserTool({ radius: (event) => (event.pointerType === "touch" ? 24 : 8) }),
};
for (const [id, makeTool] of Object.entries(tools)) {
  button(id).addEventListener("click", () => {
    drawing.tool = makeTool();
    for (const other of Object.keys(tools)) {
      button(other).setAttribute("aria-pressed", String(other === id));
    }
  });
}

button("undo").addEventListener("click", () => drawing.undo());
button("redo").addEventListener("click", () => drawing.redo());
button("clear").addEventListener("click", () => {
  drawing.remove(drawing.shapes.map((shape) => shape.id));
});
const sync = () => {
  button("undo").disabled = !drawing.canUndo;
  button("redo").disabled = !drawing.canRedo;
  button("clear").disabled = drawing.shapes.length === 0;
};
sync();
drawing.onChange(sync);
