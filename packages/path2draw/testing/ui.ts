import axe from "axe-core";
import { afterEach } from "vitest";

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const f of cleanup.splice(0).reverse()) f();
});

export function later(f: () => void): void {
  cleanup.push(f);
}
const CANVAS = { left: 20, top: 30, cssWidth: 400, width: 800, height: 600 };
const cssPixelsPerUnit = CANVAS.cssWidth / CANVAS.width;

/**
 * Puts a canvas of 800 by 600 on the page and makes a drawing on it with `draw`: the `draw` of
 * path2draw, which the test passes (the tools do not import the code they test).
 */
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

export async function axeViolations(element: Element): Promise<string[]> {
  const result = await axe.run(element);
  return result.violations.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`,
  );
}
