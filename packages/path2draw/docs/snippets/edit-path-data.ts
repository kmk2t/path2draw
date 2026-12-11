import { draw, isValidationError, moveTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const field = document.querySelector<HTMLTextAreaElement>("#d")!;
const message = document.querySelector<HTMLElement>("#error")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: moveTool(),
});
drawing.add("M100 100L300 100L300 250Z", { fillStyle: "#3366cc" });

// "select" fires when another shape is selected, and when new geometry gives the shape a new Path2D.
drawing.addEventListener("select", () => {
  const path = drawing.selected;
  field.value = (path && drawing.get(path)?.d) ?? "";
  message.textContent = "";
});

document.querySelector("#apply")!.addEventListener("click", () => {
  const path = drawing.selected;
  if (!path) return;
  try {
    drawing.update(path, { shape: field.value });
    message.textContent = "";
  } catch (error) {
    if (!isValidationError(error)) throw error;
    message.textContent = error.issues[0]?.message ?? "Not path data";
  }
});
