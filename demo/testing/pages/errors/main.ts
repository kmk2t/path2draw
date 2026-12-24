import { draw, isValidationError, penTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const input = document.querySelector<HTMLInputElement>("#d")!;
const status = document.querySelector<HTMLElement>("#status")!;

const drawing = draw(canvas, { width: 800, height: 600, background: "#fff", tool: penTool() });

document.querySelector("#form")!.addEventListener("submit", (event) => {
  event.preventDefault();
  try {
    drawing.update([
      { id: crypto.randomUUID(), d: input.value, style: { strokeStyle: "#1c7ed6", lineWidth: 6 } },
    ]);
    status.textContent = `Added. Shapes: ${drawing.shapes.length}.`;
  } catch (error) {
    if (!isValidationError(error)) throw error; // anything else is a bug of yours
    // Nothing was written. Every problem has a path ("d" is the path data), a code, an offset and a message.
    const [issue] = error.issues;
    status.textContent = `Not added (${issue?.path}, ${issue?.code}, offset ${issue?.offset}): ${issue?.message}`;
  }
});
