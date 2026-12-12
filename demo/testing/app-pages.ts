// Helpers of the tests of the example pages that show the app of path2draw/ui.
import { type DrawingApp, type DrawingAppOptions, mountDrawingApp } from "path2draw/ui";
import { userEvent } from "vitest/browser";
import { appCanvas, fire, frames } from "./page.ts";
import { later } from "./ui.ts";

/** Mounts the app in a box of 800 by 600 at the top left of the page, and takes it away after the test. */
export function mountApp(options: DrawingAppOptions = {}) {
  const container = document.createElement("div");
  container.style.cssText = "position:fixed;left:0;top:0;width:800px;height:600px";
  document.body.append(container);
  const app: DrawingApp = mountDrawingApp(container, options);
  later(() => {
    app.destroy();
    container.remove();
  });
  return { app, container, canvas: appCanvas(container) };
}

const WHOLE = { width: 1, height: 1 };

/** Draws a line across the middle of the canvas, from a quarter to three quarters of its width. */
export async function drawAcross(canvas: HTMLCanvasElement, y = 0.5): Promise<void> {
  fire(canvas, "pointerdown", 0.25, y, {}, WHOLE);
  fire(canvas, "pointermove", 0.5, y, {}, WHOLE);
  fire(canvas, "pointermove", 0.75, y, {}, WHOLE);
  fire(canvas, "pointerup", 0.75, y, {}, WHOLE);
  await frames();
}

/** Draws a line from (x1, y1) to (x2, y2), in fractions of the canvas, without waiting. */
export function drawLine(
  canvas: HTMLCanvasElement,
  [x1, y1]: readonly [number, number] = [0.2, 0.2],
  [x2, y2]: readonly [number, number] = [0.6, 0.6],
): void {
  fire(canvas, "pointerdown", x1, y1, {}, WHOLE);
  fire(canvas, "pointermove", (x1 + x2) / 2, (y1 + y2) / 2, {}, WHOLE);
  fire(canvas, "pointermove", x2, y2, {}, WHOLE);
  fire(canvas, "pointerup", x2, y2, {}, WHOLE);
}

export const pressInDialog = (button: "done" | "cancel") =>
  (document.querySelector(`.p2d-dialog-${button}`) as HTMLButtonElement).click();

export const red = ([r, g, b]: readonly number[]) =>
  (r ?? 0) > 150 && (g ?? 255) < 100 && (b ?? 255) < 100;

/** Opens the Download menu of the app in `root` and presses the format (one format is a button of its own). */
export async function exportAs(root: ParentNode, format: "svg" | "png"): Promise<void> {
  const part = root.querySelector(".p2d-export") as HTMLElement;
  if (part.querySelector(".p2d-menu")) {
    await userEvent.click(part.querySelector("button") as HTMLButtonElement);
  }
  const name = `Download as ${format.toUpperCase()}`;
  const item = [...part.querySelectorAll("button")].find(
    (b) => (b.getAttribute("aria-label") ?? b.textContent) === name,
  );
  await userEvent.click(item as HTMLButtonElement);
}
