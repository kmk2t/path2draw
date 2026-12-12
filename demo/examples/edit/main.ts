import { draw, editTool, isValidationError } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const field = document.querySelector<HTMLTextAreaElement>("#d")!;
const status = document.querySelector<HTMLElement>("#status")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: editTool(),
});
drawing.add("M100 300L300 150L500 300", { strokeStyle: "#111", lineWidth: 6 });
const triangle = drawing.add("M550 150L700 150L625 280Z", { fillStyle: "#f08c00" });
drawing.add("M100 400L300 400L300 520L100 520Z", {
  fillStyle: "#74c0fc",
  strokeStyle: "#1c7ed6",
  lineWidth: 4,
});

// The tool selects the shape that is pressed. Your code can select one too.
drawing.select(triangle);
field.value = drawing.get(triangle)?.d ?? "";

// "select" fires when drawing.selected changes, and when an edit gives the shape a new Path2D.
drawing.addEventListener("select", () => {
  const path = drawing.selected;
  field.value = (path && drawing.get(path)?.d) ?? "";
  status.textContent = "";
});

// A path data that does not parse throws a ValidationError and changes nothing.
document.querySelector("#apply")!.addEventListener("click", () => {
  const path = drawing.selected;
  if (!path) return;
  try {
    drawing.update(path, { shape: field.value });
    status.textContent = "";
  } catch (error) {
    if (!isValidationError(error)) throw error;
    status.textContent = error.issues[0]?.message ?? "Not path data";
  }
});
