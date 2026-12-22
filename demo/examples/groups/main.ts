import { type Drawing, draw, moveTool, type ShapeUpdate } from "path2draw";
import { mountDrawingApp } from "path2draw/ui";

const ink = { strokeStyle: "#1f2328", lineWidth: 6 };
const face: ShapeUpdate[] = [
  { id: "head", d: (path) => path.arc(200, 200, 120, 0, Math.PI * 2), style: ink },
  { id: "left-eye", d: (path) => path.arc(160, 170, 14, 0, Math.PI * 2), style: ink },
  { id: "right-eye", d: (path) => path.arc(240, 170, 14, 0, Math.PI * 2), style: ink },
  { id: "mouth", d: "M150 250q50 40 100 0", style: ink },
];

function drawFace(drawing: Drawing) {
  drawing.update(face);
  const eyes = drawing.group(["left-eye", "right-eye"])!;
  drawing.group(["head", eyes, "mouth"]);
}

const app = mountDrawingApp(document.querySelector<HTMLElement>("#app")!, {
  width: 800,
  height: 600,
  tool: "select",
});
drawFace(app.drawing);

const drawing = draw(document.querySelector<HTMLCanvasElement>("#board")!, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: moveTool(),
});
drawFace(drawing);

const onClick = (id: string, act: () => void) =>
  document.querySelector(`#${id}`)!.addEventListener("click", act);

onClick("group", () => {
  const group = drawing.group(drawing.shapes.map((shape) => shape.id));
  if (group) drawing.select([group]);
});
onClick("ungroup", () => drawing.ungroup(drawing.selection.ids));
onClick("duplicate", () =>
  drawing.select(drawing.duplicate(drawing.selection.ids, { offset: { x: 240, y: 40 } })),
);
onClick("bigger", () => {
  const box = drawing.selection.bounds;
  if (!box) return;
  const transformBy = new DOMMatrix().scale(1.2, 1.2, 1, box.x, box.y);
  drawing.update(drawing.selection.ids.map((id) => ({ id, transformBy })));
});
onClick("undo", () => drawing.undo());
