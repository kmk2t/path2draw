import { draw, moveTool } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const color = document.querySelector<HTMLInputElement>("#color")!;
let selected: Path2D | null = null;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: moveTool({
    onSelect(path) {
      selected = path; // the Path2D that was pressed, or null
      // Show the color of the pressed shape in the picker
      if (path) color.value = drawing.get(path)?.style.fillStyle ?? color.value;
    },
  }),
});

color.addEventListener("input", () => {
  // One undo step for each change of the color. Nothing is selected: nothing changes
  if (selected) drawing.update(selected, { style: { fillStyle: color.value } });
});

drawing.add("M100 100L300 100L300 250L100 250Z", { fillStyle: "#3366cc" });
drawing.add((path) => path.arc(550, 400, 80, 0, Math.PI * 2), { fillStyle: "#33aa66" });
