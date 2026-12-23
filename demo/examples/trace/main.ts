import { draw, moveTool, penTool } from "path2draw";
import { traceImage } from "path2draw/trace";
import { coloredLogo, logo, photoOfColoredPens, photoOfPaper } from "./samples.ts";

const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
const source = document.querySelector<HTMLCanvasElement>("#source")!;
const file = document.querySelector<HTMLInputElement>("#file")!;
const colors = document.querySelector<HTMLSelectElement>("#colors")!;
const status = document.querySelector<HTMLElement>("#status")!;

const WIDTH = 800;
const HEIGHT = 600;
const drawing = draw(document.querySelector<HTMLCanvasElement>("#board")!, {
  width: WIDTH,
  height: HEIGHT,
  background: "#fff",
  color: "#e8590c",
  lineWidth: 5,
  tool: moveTool(),
});

function show(picture: HTMLCanvasElement | ImageBitmap) {
  source.width = picture.width;
  source.height = picture.height;
  source.getContext("2d")!.drawImage(picture, 0, 0);
}

function fitInDrawing({ width, height }: { width: number; height: number }) {
  const scale = Math.min(WIDTH / width, HEIGHT / height);
  const [x, y] = [(WIDTH - width * scale) / 2, (HEIGHT - height * scale) / 2];
  return [scale, 0, 0, scale, x, y] as const;
}

let tracing: AbortController | undefined;
let shown: HTMLCanvasElement | ImageBitmap | undefined;

async function trace(picture: HTMLCanvasElement | ImageBitmap) {
  tracing?.abort();
  tracing = new AbortController();
  const { signal } = tracing;
  shown = picture;
  show(picture);
  status.textContent = "Tracing…";
  const started = performance.now();
  try {
    const shapes = await traceImage(picture, { colors: Number(colors.value), signal });
    const ms = Math.round(performance.now() - started);

    const transform = fitInDrawing(picture);

    drawing.remove(drawing.shapes.map((shape) => shape.id));
    const ids = drawing.update(shapes.map((shape) => ({ ...shape, transform })));
    drawing.select(ids);
    status.textContent = shapes.length
      ? `${shapes.length} shapes in ${ms} ms, selected as one group`
      : "Nothing but background in this picture";
  } catch (error) {
    if (signal.aborted) return;
    status.textContent = `The picture could not be traced: ${error instanceof Error ? error.message : error}`;
  }
}

for (const [id, sample, itsColors] of [
  ["photo", photoOfPaper, 2],
  ["logo", logo, 2],
  ["colored-logo", coloredLogo, 8],
  ["pens", photoOfColoredPens, 8],
] as const) {
  button(id).addEventListener("click", () => {
    colors.value = String(itsColors);
    void trace(sample());
  });
}
colors.addEventListener("change", () => {
  if (shown) void trace(shown);
});
file.addEventListener("change", async () => {
  const [chosen] = file.files ?? [];
  file.value = "";
  if (!chosen) return;
  try {
    await trace(await createImageBitmap(chosen));
  } catch {
    status.textContent = "This file is not a picture that the browser can open";
  }
});

const pick = (id: "move" | "pen") => {
  drawing.tool = id === "move" ? moveTool() : penTool();
  button("tool-move").setAttribute("aria-pressed", String(id === "move"));
  button("tool-pen").setAttribute("aria-pressed", String(id === "pen"));
};
button("tool-move").addEventListener("click", () => pick("move"));
button("tool-pen").addEventListener("click", () => pick("pen"));
button("duplicate").addEventListener("click", () =>
  drawing.select(drawing.duplicate(drawing.selection.ids, { offset: { x: 40, y: 40 } })),
);
button("ungroup").addEventListener("click", () => drawing.ungroup(drawing.selection.ids));
button("undo").addEventListener("click", () => drawing.undo());

void trace(photoOfPaper());
