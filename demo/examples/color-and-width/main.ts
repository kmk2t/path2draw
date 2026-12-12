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
const dashed: PathStyle = { strokeStyle: "#111", lineWidth: 4, lineCap: "round", lineDash: [8, 8] };
drawing.add("M100 100L700 100", dashed);
drawing.add("M100 200L300 200L200 400Z", { fillStyle: "#c33", fillRule: "evenodd" });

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
  const last = drawing.paths.at(-1);
  if (!last) return;
  drawing.update(last, {
    style: {
      strokeStyle: color.value,
      lineWidth: Number(width.value),
      fillStyle: fill.checked ? color.value : undefined,
    },
  });
});

button("undo").addEventListener("click", () => drawing.undo());
drawing.watch(() => {
  button("undo").disabled = !drawing.canUndo;
  button("restyle").disabled = drawing.paths.length === 0;
});
