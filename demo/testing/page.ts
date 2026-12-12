// Opens an example page in the test: its body (and the styles of its head) without its script, then the
// test imports the script of the page (`await import("./main.ts")`), as the browser does.
import { afterEach, vi } from "vitest";
// Every example page links it.
import "../examples/page.css";

const DRAWING_WIDTH = 800;
const DRAWING_HEIGHT = 600;

type Point = readonly [x: number, y: number];

afterEach(() => {
  document.body.innerHTML = "";
  document.body.removeAttribute("style");
  localStorage.clear();
  vi.restoreAllMocks();
});

/**
 * Puts the body of the example page `html` (an `index.html?raw`) on the page, and returns its first
 * canvas, if it has one.
 */
export function openPage(html: string): HTMLCanvasElement | null {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const styles = [...parsed.head.querySelectorAll("style")].map((s) => s.outerHTML).join("");
  for (const script of parsed.body.querySelectorAll("script")) script.remove();
  document.documentElement.lang = parsed.documentElement.lang || "en";
  document.body.style.margin = "0";
  document.body.innerHTML = styles + parsed.body.innerHTML;
  const canvas = document.querySelector("canvas");
  if (canvas) uncaptured(canvas);
  return canvas;
}

export const $ = <E extends Element = HTMLElement>(selector: string, root: ParentNode = document) =>
  root.querySelector(selector) as E;
export const button = (id: string) => $<HTMLButtonElement>(`#${id}`);

export const frames = async (n = 3) => {
  for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r));
};

/** Synthetic pointers cannot be captured. */
export function uncaptured(canvas: HTMLCanvasElement): HTMLCanvasElement {
  canvas.setPointerCapture = () => {};
  return canvas;
}

/**
 * Fires a pointer event on `canvas` at (x, y) of a drawing of `width` by `height` units (800 by 600 if
 * not given) that fills the canvas.
 */
export function fire(
  canvas: HTMLCanvasElement,
  type: string,
  x: number,
  y: number,
  init: PointerEventInit = {},
  size: { width: number; height: number } = { width: DRAWING_WIDTH, height: DRAWING_HEIGHT },
): void {
  const rect = canvas.getBoundingClientRect();
  canvas.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      isPrimary: true,
      pointerType: "mouse",
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: rect.left + x * (rect.width / size.width),
      clientY: rect.top + y * (rect.height / size.height),
      ...init,
    }),
  );
}

/** Drags through `points` (units of an 800 by 600 drawing) and waits for the frames. */
export async function drag(
  canvas: HTMLCanvasElement,
  points: readonly Point[],
  init: PointerEventInit = {},
): Promise<void> {
  const [first, ...rest] = points as [Point, ...Point[]];
  fire(canvas, "pointerdown", ...first, init);
  for (const p of rest) fire(canvas, "pointermove", ...p, init);
  fire(canvas, "pointerup", ...(points.at(-1) ?? first), init);
  await frames();
}

/** Presses a key on `target` and returns the event, to see whether the page took it. */
export function key(init: KeyboardEventInit, target: EventTarget = document.body): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

type Rgba = readonly [r: number, g: number, b: number, a: number];
const SAMPLE_REACH = 4;

/** The pixels around (x, y) of an 800 by 600 drawing on `canvas`. */
export function around(canvas: HTMLCanvasElement, x: number, y: number): Rgba[] {
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const pixelsPerUnit = canvas.width / DRAWING_WIDTH;
  const size = Math.round(2 * SAMPLE_REACH * pixelsPerUnit);
  const left = Math.round((x - SAMPLE_REACH) * pixelsPerUnit);
  const top = Math.round((y - SAMPLE_REACH) * pixelsPerUnit);
  const { data } = ctx.getImageData(left, top, size, size);
  const pixels: Rgba[] = [];
  for (let i = 0; i < data.length; i += 4) {
    pixels.push([data[i], data[i + 1], data[i + 2], data[i + 3]] as unknown as Rgba);
  }
  return pixels;
}
export const dark = ([r, g, , a]: Rgba) => r < 200 && g < 200 && a > 200;
export const white = ([r, g, , a]: Rgba) => r > 240 && g > 240 && a > 200;
export const isDark = (canvas: HTMLCanvasElement, x: number, y: number) =>
  around(canvas, x, y).some(dark);
export const isWhite = (canvas: HTMLCanvasElement, x: number, y: number) =>
  around(canvas, x, y).every(white);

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

/** The canvas of the app of path2draw/ui in `root`. */
export const appCanvas = (root: ParentNode = document) =>
  uncaptured($<HTMLCanvasElement>(".p2d-app-canvas", root));

/** Presses `trigger`, waits for the dialog of the app and returns its canvas. */
export async function openDialog(trigger: string) {
  $<HTMLButtonElement>(trigger).click();
  const dialog = await vi.waitFor(() => {
    const found = document.querySelector("dialog.p2d-dialog");
    if (!found) throw new Error("the dialog is not open yet");
    return found;
  });
  for (const animation of dialog.getAnimations()) animation.finish();
  return appCanvas(dialog);
}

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

export const PNG_EXPORT_TIMEOUT_MS = 30_000;
