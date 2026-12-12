// Mounts the app of path2draw/ui in a box of a size the test chooses, and drives it through its DOM.
import { type DrawingAppOptions, mountDrawingApp } from "path2draw/ui";
import { later } from "./ui.ts";

export const KEY = "path2draw-app-test";
export const frames = () =>
  new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

/** The delay of `storageKey` that docs/ui.md states. */
export const SAVE_DELAY_MS = 300;

export function frame(
  width: number,
  height: number | "auto" = 600,
  parent: ParentNode = document.body,
) {
  const element = document.createElement("div");
  element.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height === "auto" ? "auto" : `${height}px`}`;
  parent.append(element);
  later(() => element.remove());
  return element;
}

export function setup(
  options: DrawingAppOptions = {},
  width = 1000,
  height: number | "auto" = 600,
) {
  const container = frame(width, height);
  const app = mountDrawingApp(container, options);
  later(() => app.destroy());
  const root = container.querySelector(".p2d-app") as HTMLElement;
  const canvas = root.querySelector(".p2d-app-canvas") as HTMLCanvasElement;
  canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
  const part = (selector: string) => root.querySelector<HTMLElement>(selector);
  const button = (name: string) =>
    (part(`button[aria-label="${name}"]`) ??
      [...root.querySelectorAll("button")].find((b) => b.textContent === name) ??
      null) as HTMLButtonElement | null;
  const toggle = () => part(".p2d-app-toggle") as HTMLButtonElement;
  const side = () => part(".p2d-app-side") as HTMLElement;
  const tools = () =>
    [...root.querySelectorAll<HTMLInputElement>(".p2d-toolbar input")].map((r) => r.value);
  return { container, app, root, canvas, part, button, toggle, side, tools };
}

/** A pointer event at a fraction of the width and of the height of the canvas. */
export function fire(
  canvas: HTMLCanvasElement,
  type: string,
  [x, y]: [number, number],
  init: PointerEventInit = {},
): void {
  const box = canvas.getBoundingClientRect();
  canvas.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      isPrimary: true,
      pointerType: "mouse",
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: box.left + box.width * x,
      clientY: box.top + box.height * y,
      ...init,
    }),
  );
}

export function drawLine(canvas: HTMLCanvasElement): void {
  fire(canvas, "pointerdown", [0.2, 0.2]);
  fire(canvas, "pointermove", [0.4, 0.3]);
  fire(canvas, "pointermove", [0.6, 0.6]);
  fire(canvas, "pointerup", [0.6, 0.6]);
}

export function key(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

export const forget = () => {
  localStorage.removeItem(KEY);
  later(() => localStorage.removeItem(KEY));
};
