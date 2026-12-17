import { draw, type PathStyle, penTool, shapeTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
const input = (id: string) => document.querySelector<HTMLInputElement>(`#${id}`)!;
const [color, width, fill] = [input("color"), input("width"), input("fill")];

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool(),
  color: color.value,
  lineWidth: Number(width.value),
});

// A style is plain data with the names of the canvas: strokeStyle, fillStyle, lineWidth, lineDash…
// You choose the id of a shape you add, and use it to change the shape later.
const dashed: PathStyle = { strokeStyle: "#111", lineWidth: 4, lineCap: "round", lineDash: [8, 8] };
drawing.update([
  { id: "dashed-line", d: "M100 100L700 100", style: dashed },
  {
    id: "triangle",
    d: "M100 200L300 200L200 400Z",
    style: { fillStyle: "#c33", fillRule: "evenodd" },
  },
]);

// These are for the next line or shape. The ones already drawn keep their look.
const setFill = () => {
  drawing.fill = fill.checked ? color.value : null;
};
color.addEventListener("input", () => {
  drawing.color = color.value;
  setFill();
});
width.addEventListener("input", () => {
  drawing.lineWidth = Number(width.value);
});
fill.addEventListener("change", setFill);

const tools = { pen: () => penTool(), rect: () => shapeTool() };
for (const [id, makeTool] of Object.entries(tools)) {
  button(id).addEventListener("click", () => {
    drawing.tool = makeTool();
    for (const other of Object.keys(tools)) {
      button(other).setAttribute("aria-pressed", String(other === id));
    }
  });
}

// update lays the style you give over the style the shape has, as one undo step.
// undefined takes a property away: here, the fill of a shape when Fill is off.
button("restyle").addEventListener("click", () => {
  const top = drawing.shapes.at(-1); // shapes are in their order, the topmost last
  if (!top) return;
  drawing.update([
    {
      id: top.id,
      style: {
        strokeStyle: color.value,
        lineWidth: Number(width.value),
        fillStyle: fill.checked ? color.value : undefined,
      },
    },
  ]);
});

button("undo").addEventListener("click", () => drawing.undo());
const sync = () => {
  button("undo").disabled = !drawing.canUndo;
  button("restyle").disabled = drawing.shapes.length === 0;
};
sync();
drawing.onChange(sync);
