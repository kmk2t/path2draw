import { draw } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, { width: 800, height: 600, background: "#fff" });

const circle = drawing.add((path) => path.arc(400, 300, 100, 0, Math.PI * 2), {
  fillStyle: "#36c",
  strokeStyle: "#111",
  lineWidth: 4,
});

// update lays the style you give over the style the shape has; its other properties stay.
drawing.update(circle, { style: { fillStyle: "#c33", lineWidth: 12 } }); // circle, the same Path2D
drawing.get(circle)?.style; // { fillStyle: "#c33", strokeStyle: "#111", lineWidth: 12 }

// To build the new value from the old one, read it with get.
const { lineWidth = 1 } = drawing.get(circle)?.style ?? {};
drawing.update(circle, { style: { lineWidth: lineWidth + 8 } }); // 20 now

// undefined takes a property away: the circle is not filled any more.
drawing.update(circle, { style: { fillStyle: undefined } });
drawing.undo(); // each update is one undo step: the fill is back

// The shape did not change, so it is the same Path2D, in the same place in paths.
drawing.paths[0] === circle; // true
