import { type Drawing, draw, eraserTool, moveTool, penTool, type ShapeChanges } from "path2draw";
import { connect } from "./connect.ts";

const $ = <E extends HTMLElement>(id: string) => document.querySelector<E>(`#${id}`)!;
const size = { width: 800, height: 600, background: "#fff" };
const yours = draw($<HTMLCanvasElement>("board"), { ...size, tool: penTool({ lineWidth: 4 }) });
const copy = draw($<HTMLCanvasElement>("copy"), { ...size, tool: penTool({ lineWidth: 4 }) });

const status = $("status");
const count = (n: number) => `${n} ${n === 1 ? "shape" : "shapes"}`;
const showSent = (to: string) => (shapes: ShapeChanges) => {
  const removed = Object.values(shapes).filter((shape) => shape === null).length;
  const written = Object.keys(shapes).length - removed;
  const parts: string[] = [];
  if (written > 0) parts.push(`${count(written)} to write`);
  if (removed > 0) parts.push(`${count(removed)} to remove`);
  status.textContent = `Sent to ${to}: ${parts.join(", ")}.`;
};
connect(yours, copy, showSent("the other copy"));
connect(copy, yours, showSent("yours"));

const tools = {
  "tool-pen": () => penTool({ lineWidth: 4 }),
  "tool-eraser": () => eraserTool(),
  "tool-part": () => eraserTool({ part: true }),
  "tool-move": () => moveTool(),
};
for (const [id, make] of Object.entries(tools)) {
  $(id).addEventListener("click", () => {
    yours.tool = make();
    copy.tool = make();
    for (const other of Object.keys(tools)) {
      $(other).setAttribute("aria-pressed", String(other === id));
    }
  });
}

const buttons = (drawing: Drawing, prefix: string) => {
  $<HTMLButtonElement>(`${prefix}undo`).addEventListener("click", () => drawing.undo());
  $<HTMLButtonElement>(`${prefix}redo`).addEventListener("click", () => drawing.redo());
  $<HTMLButtonElement>(`${prefix}clear`).addEventListener("click", () => drawing.clear());
  drawing.watch(() => {
    $<HTMLButtonElement>(`${prefix}undo`).disabled = !drawing.canUndo;
    $<HTMLButtonElement>(`${prefix}redo`).disabled = !drawing.canRedo;
    $<HTMLButtonElement>(`${prefix}clear`).disabled = drawing.paths.length === 0;
  });
};
buttons(yours, "");
buttons(copy, "copy-");
