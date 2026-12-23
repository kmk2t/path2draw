import { type DrawingApp, type DrawingAppOptions, mountDrawingApp } from "path2draw/ui";
import { measurePaperWith, paperBox } from "./paper.ts";
import { later, openLayers } from "./ui.ts";

type Point = readonly [x: number, y: number];

export const DRAWING = { width: 800, height: 600 } as const;

export function frame(width: number, height: number): HTMLElement {
  const element = document.createElement("div");
  element.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px`;
  document.body.append(element);
  later(() => element.remove());
  return element;
}

export function mountApp(options: DrawingAppOptions = {}, width = 1000, height = 640) {
  const container = frame(width, height);
  const app: DrawingApp = mountDrawingApp(container, { ...DRAWING, ...options });
  later(() => app.destroy());
  const root = container.querySelector<HTMLElement>(".p2d-app") as HTMLElement;
  const canvas = root.querySelector<HTMLCanvasElement>(".p2d-app-canvas") as HTMLCanvasElement;
  canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
  measurePaperWith(canvas, app.drawing);
  return { container, app, drawing: app.drawing, root, canvas };
}

export function mountAppWithLayers(...args: Parameters<typeof mountApp>) {
  const parts = mountApp(...args);
  openLayers(parts.root);
  return parts;
}

function fire(canvas: HTMLCanvasElement, type: string, [x, y]: Point, pointerType: string): void {
  const rect = paperBox(canvas);
  const { width, height } = DRAWING;
  canvas.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      isPrimary: true,
      pointerType,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: rect.left + (x * rect.width) / width,
      clientY: rect.top + (y * rect.height) / height,
    }),
  );
}

export function dragOn(canvas: HTMLCanvasElement, points: readonly Point[], pointerType = "mouse") {
  const [first, ...rest] = points as [Point, ...Point[]];
  fire(canvas, "pointerdown", first, pointerType);
  for (const p of rest) fire(canvas, "pointermove", p, pointerType);
  fire(canvas, "pointerup", points.at(-1) ?? first, pointerType);
}

export const LINE: readonly Point[] = [
  [100, 100],
  [200, 150],
  [300, 300],
];

export function press(
  target: EventTarget,
  key: string,
  init: KeyboardEventInit = {},
): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

export const theme = (container: HTMLElement, name: "light" | "dark") => {
  container.style.background = name === "dark" ? "#15171a" : "#ffffff";
};
