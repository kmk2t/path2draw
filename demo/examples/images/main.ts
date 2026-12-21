import { draw, eraserTool, imageShape, moveTool, penTool, type Tool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
const file = document.querySelector<HTMLInputElement>("#file")!;
const status = document.querySelector<HTMLElement>("#status")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  color: "#e8590c",
  lineWidth: 5,
});

function samplePicture(): HTMLCanvasElement {
  const picture = Object.assign(document.createElement("canvas"), { width: 1200, height: 800 });
  const ctx = picture.getContext("2d")!;
  const sky = ctx.createLinearGradient(0, 0, 0, 800);
  sky.addColorStop(0, "#74c0fc");
  sky.addColorStop(1, "#d0ebff");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1200, 800);
  ctx.fillStyle = "#ffd43b";
  ctx.beginPath();
  ctx.arc(900, 220, 110, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#69db7c";
  ctx.beginPath();
  ctx.ellipse(350, 900, 700, 360, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#40c057";
  ctx.beginPath();
  ctx.ellipse(950, 960, 650, 330, 0, 0, Math.PI * 2);
  ctx.fill();
  return picture;
}

async function insert(source: Blob | CanvasImageSource) {
  status.textContent = "";
  try {
    const [id] = drawing.update([await imageShape(source, drawing)]);
    drawing.select([id!]);
  } catch (error) {
    status.textContent = `The picture could not be placed: ${error instanceof Error ? error.message : error}`;
  }
}

file.addEventListener("change", async () => {
  const [chosen] = file.files ?? [];
  if (chosen) await insert(chosen);
  file.value = "";
});

const tools: Record<string, () => Tool> = {
  move: () => moveTool(),
  pen: () => penTool(),
  eraser: () => eraserTool(),
};
const pick = (id: string) => {
  drawing.tool = tools[id]!();
  for (const other of Object.keys(tools)) {
    button(`tool-${other}`).setAttribute("aria-pressed", String(other === id));
  }
};
for (const id of Object.keys(tools)) button(`tool-${id}`).addEventListener("click", () => pick(id));
pick("move");

button("undo").addEventListener("click", () => drawing.undo());
button("redo").addEventListener("click", () => drawing.redo());
const sync = () => {
  button("undo").disabled = !drawing.canUndo;
  button("redo").disabled = !drawing.canRedo;
};
sync();
drawing.onChange(sync);

void insert(samplePicture());
