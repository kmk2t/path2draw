import { draw, penTool } from "path2draw";

const drawing = draw(document.querySelector("canvas")!, { tool: penTool() });
drawing.color = "#e03131";
document.querySelector("#undo")!.addEventListener("click", () => drawing.undo());
