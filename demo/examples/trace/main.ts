import { draw, moveTool, penTool, type ShapeDraft } from "path2draw";
import { type TraceImageOptions, traceImage } from "path2draw/trace";
import {
  coloredLogo,
  logo,
  photoOfColoredPens,
  photoOfCrayons,
  photoOfFruit,
  photoOfPaper,
  photoOfThinPens,
} from "./samples.ts";

const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
const source = document.querySelector<HTMLCanvasElement>("#source")!;
const file = document.querySelector<HTMLInputElement>("#file")!;
const colors = document.querySelector<HTMLSelectElement>("#colors")!;
const method = document.querySelector<HTMLSelectElement>("#method")!;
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
  const [left, top] = [(WIDTH - width * scale) / 2, (HEIGHT - height * scale) / 2];
  return (shape: ShapeDraft): ShapeDraft => {
    const place = shape.transform;
    const [x, y] = place && "length" in place ? [place[4], place[5]] : [0, 0];
    return { ...shape, transform: [scale, 0, 0, scale, left + x * scale, top + y * scale] };
  };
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
    const shapes = await traceImage(picture, {
      method: method.value as TraceImageOptions["method"],
      colors: Number(colors.value),
      signal,
    });
    const ms = Math.round(performance.now() - started);

    drawing.remove(drawing.shapes.map((shape) => shape.id));
    const ids = drawing.update(shapes.map(fitInDrawing(picture)));
    drawing.select(ids);
    const groups = new Set(shapes.flatMap((shape) => shape.groups ?? [])).size;
    const kind = shapes[0]?.image ? "images" : "shapes";
    const selected = groups > 1 ? `${groups} groups` : groups ? "one group" : "";
    const found = `${shapes.length} ${kind} in ${ms} ms, selected${selected && ` as ${selected}`}`;
    status.textContent = shapes.length ? found : "Nothing but background in this picture";
  } catch (error) {
    if (signal.aborted) return;
    status.textContent = `The picture could not be traced: ${error instanceof Error ? error.message : error}`;
  }
}

for (const [id, sample, itsColors, itsMethod] of [
  ["photo", photoOfPaper, 2, "areas"],
  ["logo", logo, 2, "areas"],
  ["colored-logo", coloredLogo, 8, "areas"],
  ["pens", photoOfColoredPens, 8, "areas"],
  ["fruit", photoOfFruit, 8, "photo"],
  ["crayons", photoOfCrayons, 8, "cutout"],
  ["thin-pens", photoOfThinPens, 8, "lineart"],
] as const) {
  button(id).addEventListener("click", () => {
    colors.value = String(itsColors);
    method.value = itsMethod;
    void trace(sample());
  });
}
for (const select of [colors, method]) {
  select.addEventListener("change", () => {
    if (shown) void trace(shown);
  });
}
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
