import axe from "axe-core";
import { afterEach } from "vitest";
import { laidOut } from "./wait.ts";

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const f of cleanup.splice(0).reverse()) f();
});

export function later(f: () => void): void {
  cleanup.push(f);
}

export function openLayers(root: ParentNode): void {
  const toggle = root.querySelector<HTMLButtonElement>(".p2d-app-toggle");
  if (toggle?.getAttribute("aria-expanded") === "false") toggle.click();
}

export function openSettings(root: ParentNode, tab?: string): void {
  const open = root.querySelector<HTMLButtonElement>(".p2d-open-settings");
  if (!open) throw new Error("the list has no button of the settings");
  open.click();
  if (!tab) return;
  const tabs = [...root.querySelectorAll<HTMLButtonElement>(".p2d-settings-tab")];
  const wanted = tabs.find((button) => button.textContent === tab);
  if (!wanted) throw new Error(`the settings have no tab ${tab}`);
  wanted.click();
}

const CANVAS = { left: 20, top: 30, cssWidth: 400, width: 800, height: 600 };
const cssPixelsPerUnit = CANVAS.cssWidth / CANVAS.width;

export function setupDrawing<D extends { destroy(): void }>(
  draw: (
    canvas: HTMLCanvasElement,
    options: { width: number; height: number; background: string },
  ) => D,
): { canvas: HTMLCanvasElement; drawing: D } {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:${CANVAS.left}px;top:${CANVAS.top}px;width:${CANVAS.cssWidth}px;aspect-ratio:${CANVAS.width}/${CANVAS.height}`;
  document.body.append(canvas);
  canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
  const drawing = draw(canvas, {
    width: CANVAS.width,
    height: CANVAS.height,
    background: "#fff",
  });
  later(() => {
    drawing.destroy();
    canvas.remove();
  });
  return { canvas, drawing };
}

function fire(
  canvas: HTMLCanvasElement,
  type: string,
  [x, y]: [number, number],
  pointerType: string,
): void {
  canvas.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      isPrimary: true,
      pointerType,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: CANVAS.left + x * cssPixelsPerUnit,
      clientY: CANVAS.top + y * cssPixelsPerUnit,
    }),
  );
}

export function drag(
  canvas: HTMLCanvasElement,
  points: [number, number][],
  pointerType = "mouse",
): void {
  const [first, ...rest] = points;
  if (!first) return;
  fire(canvas, "pointerdown", first, pointerType);
  for (const p of rest) fire(canvas, "pointermove", p, pointerType);
  fire(canvas, "pointerup", rest.at(-1) ?? first, pointerType);
}

export function box(): HTMLElement {
  const element = document.createElement("div");
  element.style.cssText = "position:fixed;left:20px;top:360px;width:600px";
  document.body.append(element);
  later(() => element.remove());
  return element;
}

export async function axeViolations(element: Element, only?: string[]): Promise<string[]> {
  await laidOut();
  const result = await axe.run(element, only ? { runOnly: only } : {});
  return result.violations.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`,
  );
}
