import {
  draw,
  editTool,
  eraserTool,
  lineTool,
  moveTool,
  penTool,
  polylineTool,
  shapeTool,
} from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, { width: 800, height: 600 });

drawing.tool = penTool(); // every option has a default: drawing.color, drawing.lineWidth wide
drawing.tool = penTool({ strokeStyle: "#111", lineWidth: 4, minDistance: 1 });
drawing.tool = shapeTool({ strokeStyle: "#36c", lineWidth: 2, minSize: 4 });
drawing.tool = shapeTool({ shape: "roundRect", strokeStyle: "#36c", lineWidth: 2, minSize: 4 }); // Shift: a square
drawing.tool = shapeTool({ shape: "ellipse", strokeStyle: "#36c", lineWidth: 2, minSize: 4 }); // Shift: a circle
drawing.tool = lineTool({ strokeStyle: "#36c", lineWidth: 2, lineCap: "round", minLength: 4 });
drawing.tool = polylineTool({ strokeStyle: "#36c", lineWidth: 2 }); // a line of straight pieces, a point for each click
drawing.tool = eraserTool({ radius: (event) => (event.pointerType === "touch" ? 16 : 8) });
drawing.tool = eraserTool({ part: true, radius: 8 }); // erases the part of a line it touches, not all of it
drawing.tool = moveTool({
  tolerance: 6,
  onSelect: (path) => console.log(path ? "picked a Path2D" : "picked nothing"),
});
drawing.tool = editTool({ color: "#e11d48" }); // select a shape and move its points
drawing.tool = null; // display only: presses do nothing
