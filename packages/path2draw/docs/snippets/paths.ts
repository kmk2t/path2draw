import { draw } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, { width: 800, height: 600, background: "#fff" });

// Add a shape. The argument is SVG path data (a string) or a function that draws on a CanvasPath.
// A Path2D object is not accepted. What you get back is the Path2D that add created.
const triangle = drawing.add("M10 10L90 10L50 80Z", { fillStyle: "#36c" });
const circle = drawing.add((path) => path.arc(50, 50, 20, 0, Math.PI * 2), {
  strokeStyle: "#c33",
  lineWidth: 3,
});

// Every shape is a Path2D, bottom to top.
drawing.paths; // [triangle, circle]

// A Path2D is the outline only. Ask the drawing how the shape is painted and where it is now.
drawing.get(circle)?.style; // { strokeStyle: "#c33", lineWidth: 3 }
drawing.get(circle)?.transform; // a DOMMatrix: the identity until the shape is moved

// Find and remove: the Path2D is the handle.
canvas.addEventListener("dblclick", (event) => {
  const { x, y } = drawing.pointOf(event); // a DOMPoint in drawing coordinates
  const hit = drawing.pathAt(x, y); // the topmost Path2D there, or undefined
  if (hit) drawing.remove(hit); // one undo step
});

drawing.remove(triangle); // true
drawing.remove(triangle); // false: it is not in the drawing any more
drawing.undo(); // the triangle is back

drawing.clear(); // removes every shape, as one undo step
drawing.undo(); // both are back, as the same Path2D objects
drawing.paths.includes(circle); // true
