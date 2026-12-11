import { draw, editTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: editTool(), // selects the shape that is pressed; moveTool does too
});

// Leave the keys alone while the user types in a field: there they edit the text.
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

document.addEventListener("keydown", (event) => {
  if (isTyping(event.target)) return;
  // Read drawing.selected when the key is pressed: it is the Path2D the shape has now.
  const selected = drawing.selected;
  if (event.key === "Escape") {
    drawing.select(null); // the frame and the handles go; nothing is written
  } else if ((event.key === "Delete" || event.key === "Backspace") && selected) {
    event.preventDefault();
    drawing.remove(selected); // one undo step; drawing.selected is null now
  }
});

drawing.add("M100 100L300 100L300 250L100 250Z", { strokeStyle: "#36c", lineWidth: 6 });
drawing.add("M450 150L700 400", { strokeStyle: "#111", lineWidth: 6 });
