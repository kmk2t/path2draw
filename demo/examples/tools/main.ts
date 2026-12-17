import {
  draw,
  editTool,
  eraserTool,
  lineTool,
  moveTool,
  penTool,
  polylineTool,
  shapeTool,
  type Tool,
} from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  color: "#1c7ed6",
  lineWidth: 4,
  tool: penTool(),
});
drawing.update([
  {
    id: "box",
    d: "M80 70H260V190H80Z",
    style: { fillStyle: "#a5d8ff", strokeStyle: "#1c7ed6", lineWidth: 4 },
  },
]);

// Every option has a default: a tool draws in drawing.color and drawing.lineWidth.
const tools: Record<string, () => Tool | null> = {
  pen: () => penTool(),
  line: () => lineTool({ lineCap: "round" }),
  polyline: () => polylineTool(), // a line of straight pieces, a point for each click
  rect: () => shapeTool(), // Shift: a square
  round: () => shapeTool({ shape: "roundRect" }),
  ellipse: () => shapeTool({ shape: "ellipse" }), // Shift: a circle
  eraser: () => eraserTool({ radius: (event) => (event.pointerType === "touch" ? 16 : 8) }),
  part: () => eraserTool({ part: true, radius: 8 }), // erases the part of a line it touches
  move: () => moveTool(), // press a shape to move it, drag a corner to resize it
  edit: () => editTool(), // select a shape and move its points
  none: () => null, // display only: presses do nothing
};
for (const [id, makeTool] of Object.entries(tools)) {
  button(`tool-${id}`).addEventListener("click", () => {
    drawing.tool = makeTool();
    for (const other of Object.keys(tools)) {
      button(`tool-${other}`).setAttribute("aria-pressed", String(other === id));
    }
  });
}

button("undo").addEventListener("click", () => drawing.undo());
const sync = () => {
  button("undo").disabled = !drawing.canUndo;
};
sync();
drawing.onChange(sync);
