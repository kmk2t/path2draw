import type { Drawing, DrawingData } from "path2draw";
import { animate } from "path2draw/animate";
import { mountDrawingApp } from "path2draw/ui";
import area from "./sample/doodle-area.json";
import tall from "./sample/doodle-tall.json";
import wide from "./sample/doodle-wide.json";
import "./style.css";

type Area = { width: number; height: number };

const KEY_OF_THE_DEMO_BEFORE_PATH2DRAW_UI = "path2draw-demo";

function hasSavedDrawing(): boolean {
  try {
    return localStorage.getItem(KEY_OF_THE_DEMO_BEFORE_PATH2DRAW_UI) !== null;
  } catch {
    return false;
  }
}

const SNIPPET = `import { animate } from "path2draw/animate";
import { mountDrawingApp } from "path2draw/ui";

mountDrawingApp(el, { animate });
`;
const snippet = document.querySelector<HTMLButtonElement>(".snippet");
const copied = document.querySelector<HTMLElement>(".copied");
if (!snippet || !copied) throw new Error("demo: missing snippet or copied element");
snippet.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(SNIPPET);
    snippet.toggleAttribute("data-copied", true);
    copied.textContent = "Copied";
  } catch {
    copied.textContent = "Could not copy";
  }
});

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("demo: missing #app element");

/**
 * Zooms and scrolls so that `area` (drawing units, from 0, 0) is as large as the canvas lets it be, in
 * its middle: the first drawing of the demo is laid out in such an area, on an infinite canvas.
 */
function showArea(drawing: Drawing, canvas: HTMLCanvasElement, area: Area): void {
  const room = canvas.getBoundingClientRect();
  if (!(room.width > 0 && room.height > 0)) return;
  const before = {
    from: drawing.pointOf({ clientX: room.left, clientY: room.top }),
    to: drawing.pointOf({ clientX: room.right, clientY: room.bottom }),
  };
  const acrossAtZoomOne = (before.to.x - before.from.x) * drawing.view.zoom;
  const downAtZoomOne = (before.to.y - before.from.y) * drawing.view.zoom;
  drawing.changeCanvas({
    zoom: Math.min(acrossAtZoomOne / area.width, downAtZoomOne / area.height),
  });
  const from = drawing.pointOf({ clientX: room.left, clientY: room.top });
  const to = drawing.pointOf({ clientX: room.right, clientY: room.bottom });
  drawing.changeCanvas({
    scrollBy: {
      x: ((area.width - from.x - to.x) / 2) * (room.width / (to.x - from.x)),
      y: ((area.height - from.y - to.y) / 2) * (room.height / (to.y - from.y)),
    },
  });
}

const first = hasSavedDrawing()
  ? undefined
  : app.clientWidth >= app.clientHeight
    ? { data: wide, area: area.wide }
    : { data: tall, area: area.tall };
const { drawing } = mountDrawingApp(app, {
  storageKey: KEY_OF_THE_DEMO_BEFORE_PATH2DRAW_UI,
  shortcuts: "window",
  animate,
  data: first?.data as DrawingData | undefined,
});
const canvas = app.querySelector<HTMLCanvasElement>(".p2d-app-canvas");
if (first && canvas) {
  // Once the drawing has measured the canvas: its own observer was made first, so it runs first, and
  // both run before the first paint
  const once = new ResizeObserver(() => {
    once.disconnect();
    showArea(drawing, canvas, first.area);
  });
  once.observe(canvas);
}
