import { draw, editTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: editTool(),
});

drawing.add("M100 300L300 150L500 300", { strokeStyle: "#111", lineWidth: 6 });
const triangle = drawing.add("M550 150L700 150L625 280Z", { fillStyle: "#f08c00" });

// The tool selects the shape that is pressed. Your code can select one too.
drawing.select(triangle);

// "select" fires when drawing.selected changes: the Path2D of the selected shape, or null.
drawing.addEventListener("select", () => {
  console.log(drawing.selected ? "a shape is selected" : "nothing is selected");
});
