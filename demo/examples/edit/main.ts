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
drawing.update([
  { id: "line", d: "M100 300L300 150L500 300", style: { strokeStyle: "#111", lineWidth: 6 } },
  { id: "triangle", d: "M550 150L700 150L625 280Z", style: { fillStyle: "#f08c00" } },
  {
    id: "box",
    d: "M100 400L300 400L300 520L100 520Z",
    style: { fillStyle: "#74c0fc", strokeStyle: "#1c7ed6", lineWidth: 4 },
  },
]);

// The tool selects the shape that is pressed. Your code can select one too, by its id.
drawing.select(["triangle"]);
field.value = drawing.selection.shapes[0]?.d ?? "";

// onChange tells when the selection or a shape changes, also when the tool moves a point.
drawing.onChange((change) => {
  if (!change.selection && Object.keys(change.shapes).length === 0) return;
  field.value = drawing.selection.shapes[0]?.d ?? "";
  status.textContent = "";
});

// A path data that does not parse throws a ValidationError and changes nothing.
document.querySelector("#apply")!.addEventListener("click", () => {
  const [id] = drawing.selection.ids;
  if (!id) return;
  try {
    drawing.update([{ id, d: field.value }]);
    status.textContent = "";
  } catch (error) {
    if (!isValidationError(error)) throw error;
    status.textContent = error.issues[0]?.message ?? "Not path data";
  }
});
