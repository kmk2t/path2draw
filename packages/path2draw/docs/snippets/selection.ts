import { draw, moveTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
let selected: Path2D | null = null;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: moveTool({ frame: false }), // selects the shape that is pressed; no frame of its own
  // Outline the selected shape. The context is in drawing coordinates.
  // afterDraw first runs inside draw, before `drawing` has its value, so it reads `selected`.
  afterDraw(ctx) {
    if (!selected) return;
    const shape = drawing.get(selected);
    if (!shape) return; // the shape is not in the drawing any more
    const m = shape.transform; // where the shape is now; it follows a drag
    ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    ctx.strokeStyle = "#f60";
    ctx.lineWidth = (shape.style.lineWidth ?? 0) + 8;
    ctx.stroke(selected);
  },
});

// drawing.selected is the Path2D of the selected shape, or null. "select" fires when it changes.
drawing.addEventListener("select", () => {
  selected = drawing.selected;
});

drawing.add("M100 100L300 100L300 250L100 250Z", { fillStyle: "#36c" });
drawing.add((path) => path.arc(550, 400, 80, 0, Math.PI * 2), {
  strokeStyle: "#111",
  lineWidth: 6,
});
