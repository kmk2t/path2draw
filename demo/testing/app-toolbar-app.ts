import { type DrawingAppOptions, mountDrawingApp } from "path2draw/ui";
import { afterEach } from "vitest";
import { frames } from "./page.ts";
import { measurePaperWith, paperBox } from "./paper.ts";

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const f of cleanups.splice(0).reverse()) f();
});

export function later(f: () => void): void {
  cleanups.push(f);
}

export function inApp(options: DrawingAppOptions = {}, width = 1000, height = 640) {
  const container = document.createElement("div");
  container.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px`;
  document.body.append(container);
  const app = mountDrawingApp(container, options);
  later(() => {
    app.destroy();
    container.remove();
  });
  const root = container.querySelector<HTMLElement>(".p2d-app");
  const canvas = root?.querySelector<HTMLCanvasElement>(".p2d-app-canvas");
  if (!root || !canvas) throw new Error("the app did not mount");
  canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
  measurePaperWith(canvas, app.drawing);
  return { container, app, root, canvas };
}

export async function stroke(
  canvas: HTMLCanvasElement,
  points: readonly (readonly [number, number])[],
): Promise<void> {
  const box = paperBox(canvas);
  const at = (type: string, [x, y]: readonly [number, number]) =>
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
      }),
    );
  const [first, ...rest] = points as [(typeof points)[number], ...typeof points];
  at("pointerdown", first);
  for (const p of rest) at("pointermove", p);
  at("pointerup", rest.at(-1) ?? first);
  await frames();
}

export const LINE = [
  [0.2, 0.2],
  [0.4, 0.3],
  [0.6, 0.6],
] as const;

export function lastStyle(app: ReturnType<typeof inApp>["app"]) {
  return app.drawing.shapes.at(-1)?.style;
}

export const THEMES = ["light", "dark"] as const;
