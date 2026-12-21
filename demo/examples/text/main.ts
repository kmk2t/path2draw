import { draw, editTool, penTool, type TextToolOptions, type Tool, textTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
const size = document.querySelector<HTMLSelectElement>("#size")!;
const family = document.querySelector<HTMLSelectElement>("#family")!;
const color = document.querySelector<HTMLInputElement>("#color")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  color: color.value,
  lineWidth: 4,
});

// A text you write yourself gives its box as d: measure it with the same font.
const label = { value: "Our house", size: 36, family: "serif" as const };
const measure = canvas.getContext("2d")!;
measure.font = `${label.size}px ${label.family}`;
const width = Math.ceil(measure.measureText(label.value).width);
drawing.update([
  {
    d: "M120 420V260L260 150L400 260V420Z M220 420V330H300V420",
    style: { strokeStyle: "#495057", lineWidth: 4, lineJoin: "round" },
  },
  {
    d: `M0 0H${width}V${label.size * 1.2}H0Z`,
    text: label,
    style: { fillStyle: "#e8590c" },
    transform: [1, 0, 0, 1, 440, 200],
  },
]);

const textOptions = (): TextToolOptions => ({
  size: Number(size.value),
  family: family.value as TextToolOptions["family"],
});
// textTool writes in drawing.color; its size and font are options of the tool.
const tools: Record<string, () => Tool> = {
  text: () => textTool(textOptions()),
  pen: () => penTool(),
  edit: () => editTool(), // double-click a text to change its words
};
let current = "text";
const pick = (id: string) => {
  current = id;
  drawing.tool = tools[id]!();
  for (const other of Object.keys(tools)) {
    button(`tool-${other}`).setAttribute("aria-pressed", String(other === id));
  }
};
for (const id of Object.keys(tools)) button(`tool-${id}`).addEventListener("click", () => pick(id));
pick("text");
for (const select of [size, family]) {
  select.addEventListener("change", () => {
    if (current === "text") pick("text");
  });
}
color.addEventListener("input", () => {
  drawing.color = color.value;
});

button("undo").addEventListener("click", () => drawing.undo());
button("redo").addEventListener("click", () => drawing.redo());
const sync = () => {
  button("undo").disabled = !drawing.canUndo;
  button("redo").disabled = !drawing.canRedo;
};
sync();
drawing.onChange(sync);
