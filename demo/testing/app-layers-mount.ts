// Mounts the whole app of path2draw/ui in a box of the test, and draws on its canvas with synthetic pointers.
// Used by the tests of the pages app-layers, app-inspector and app-keys.
import { type DrawingApp, type DrawingAppOptions, mountDrawingApp } from "path2draw/ui";
import { later } from "./ui.ts";

type Point = readonly [x: number, y: number];

/** The size of the drawing of the apps of the tests, in drawing units. */
export const DRAWING = { width: 800, height: 600 } as const;

/** A box of `width` by `height` px at the top left of the window, which the test removes. */
export function frame(width: number, height: number): HTMLElement {
  const element = document.createElement("div");
  element.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px`;
  document.body.append(element);
  later(() => element.remove());
  return element;
}

/**
 * Mounts the app (800 by 600 drawing unless `options` say otherwise) in a box of `width` by `height` px; the
 * app is destroyed after the test. 1000 px wide puts the list of shapes beside the canvas.
 */
export function mountApp(options: DrawingAppOptions = {}, width = 1000, height = 640) {
  const container = frame(width, height);
  const app: DrawingApp = mountDrawingApp(container, { ...DRAWING, ...options });
  later(() => app.destroy());
  const root = container.querySelector<HTMLElement>(".p2d-app") as HTMLElement;
  const canvas = root.querySelector<HTMLCanvasElement>(".p2d-app-canvas") as HTMLCanvasElement;
  canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
  return { container, app, drawing: app.drawing, root, canvas };
}

function fire(canvas: HTMLCanvasElement, type: string, [x, y]: Point, pointerType: string): void {
  const rect = canvas.getBoundingClientRect();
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

/** Drags on the canvas of the app through `points` (units of an 800 by 600 drawing, zoom 100%). */
export function dragOn(canvas: HTMLCanvasElement, points: readonly Point[], pointerType = "mouse") {
  const [first, ...rest] = points as [Point, ...Point[]];
  fire(canvas, "pointerdown", first, pointerType);
  for (const p of rest) fire(canvas, "pointermove", p, pointerType);
  fire(canvas, "pointerup", points.at(-1) ?? first, pointerType);
}

/** A line of three points: with the pen it is one shape. */
export const LINE: readonly Point[] = [
  [100, 100],
  [200, 150],
  [300, 300],
];

/** Presses a key on `target`, and returns the event to see whether the app took it. */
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
