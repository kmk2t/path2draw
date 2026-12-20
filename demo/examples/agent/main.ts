import { draw, penTool } from "path2draw";
import { type DrawingTools, registerDrawingTools } from "path2draw/agent";

declare global {
  interface Window {
    path2drawTools: DrawingTools;
  }
}

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
const surface = document.querySelector<HTMLElement>("#surface")!;
const result = document.querySelector<HTMLTextAreaElement>("#result")!;

const drawing = draw(canvas, {
  width: 800,
  height: 600,
  background: "#fff",
  tool: penTool({ lineWidth: 4 }),
});

// The tools go to WebMCP when the browser has it. Nothing is written on window by the library:
// this page puts the tools there itself, so the buttons and a test can call them.
const tools = registerDrawingTools(drawing);
window.path2drawTools = tools;

void tools.registered.then((found) => {
  surface.textContent = found
    ? `WebMCP: the tools are registered with ${found}.`
    : "WebMCP: not found in this browser. The tools still work here, through the buttons.";
});

const HOUSE = [
  {
    rect: { x: 300, y: 300, width: 200, height: 150 },
    style: { strokeStyle: "#1c7ed6", fillStyle: "#e7f5ff", lineWidth: 4, lineJoin: "round" },
  },
  {
    polyline: {
      points: [
        [280, 300],
        [400, 200],
        [520, 300],
      ],
      closed: true,
    },
    style: { strokeStyle: "#e03131", fillStyle: "#ffe3e3", lineWidth: 4, lineJoin: "round" },
  },
  {
    rect: { x: 375, y: 370, width: 50, height: 80, radius: 6 },
    style: { strokeStyle: "#1c7ed6", fillStyle: "#a5d8ff", lineWidth: 4 },
  },
  {
    ellipse: { cx: 640, cy: 120, rx: 50, ry: 50 },
    style: { strokeStyle: "#f08c00", fillStyle: "#ffe066", lineWidth: 4 },
  },
];

let house: string[] = [];

async function call(name: string, input?: unknown): Promise<Record<string, unknown>> {
  const out = (await tools.call(name, input)) as Record<string, unknown>;
  result.value = JSON.stringify(out, null, 2);
  return out;
}

button("add").addEventListener("click", async () => {
  const out = await call("path2draw_edit_shapes", { add: HOUSE });
  house = (out.added as string[] | undefined) ?? house;
  sync();
});
button("move").addEventListener("click", async () => {
  await call("path2draw_edit_shapes", {
    change: house.map((id) => ({ id, moveBy: { dx: 40, dy: 0 } })),
  });
  sync();
});
button("remove").addEventListener("click", async () => {
  await call("path2draw_edit_shapes", { remove: house });
  sync();
});
button("undo").addEventListener("click", async () => {
  await call("path2draw_undo");
  sync();
});
button("redo").addEventListener("click", async () => {
  await call("path2draw_redo");
  sync();
});

// An agent changes the drawing through the tools, a person through the pen: the buttons follow both.
function sync() {
  const present = drawing.getByIds(house).length > 0;
  button("move").disabled = !present;
  button("remove").disabled = !present;
  button("undo").disabled = !drawing.canUndo;
  button("redo").disabled = !drawing.canRedo;
}
sync();
drawing.onChange(sync);
