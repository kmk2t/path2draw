import { vi } from "vitest";
import { frames, uncaptured } from "./docs-page.ts";

/** The examples of docs/ui.md mount the app in this element when they have no page of their own. */
export const APP = '<div id="app" style="width: 800px; height: 600px"></div>';
export const PNG_EXPORT_TIMEOUT_MS = 30_000;

/** The color at a fraction of the width and of the height of the canvas. */
export function pixel(canvas: HTMLCanvasElement, fx: number, fy: number) {
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const [r, g, b, a] = ctx.getImageData(
    Math.round(canvas.width * fx),
    Math.round(canvas.height * fy),
    1,
    1,
  ).data as unknown as [number, number, number, number];
  return [r, g, b, a] as const;
}

function fire(canvas: HTMLCanvasElement, type: string, fx: number, fy: number) {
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
      clientX: box.left + box.width * fx,
      clientY: box.top + box.height * fy,
    }),
  );
}

/** Draws a line across the middle of the canvas, from a quarter to three quarters of its width. */
export async function drawAcross(canvas: HTMLCanvasElement) {
  fire(canvas, "pointerdown", 0.25, 0.5);
  fire(canvas, "pointermove", 0.5, 0.5);
  fire(canvas, "pointermove", 0.75, 0.5);
  fire(canvas, "pointerup", 0.75, 0.5);
  await frames();
}

export const appCanvas = () =>
  uncaptured(
    document.querySelector<HTMLCanvasElement>("#app .p2d-app-canvas") as HTMLCanvasElement,
  );

/** Presses `trigger`, waits for the dialog of the app and returns its canvas. */
export async function openDialog(trigger: string) {
  (document.querySelector(trigger) as HTMLButtonElement).click();
  const dialog = await vi.waitFor(() => {
    const found = document.querySelector("dialog.p2d-dialog");
    if (!found) throw new Error("the dialog is not open yet");
    return found;
  });
  for (const animation of dialog.getAnimations()) animation.finish();
  return uncaptured(
    dialog.querySelector<HTMLCanvasElement>(".p2d-app-canvas") as HTMLCanvasElement,
  );
}

export const pressInDialog = (button: "done" | "cancel") =>
  (document.querySelector(`.p2d-dialog-${button}`) as HTMLButtonElement).click();

/** The number of shapes of a saved drawing. */
export const shapesIn = (text: string | null) =>
  Object.keys(JSON.parse(text ?? "{}").shapes ?? {}).length;

/** The next URL made by URL.createObjectURL. */
export function nextObjectUrl(): Promise<string> {
  const make = URL.createObjectURL.bind(URL);
  return new Promise((resolve) => {
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      const url = make(blob);
      resolve(url);
      return url;
    });
  });
}
