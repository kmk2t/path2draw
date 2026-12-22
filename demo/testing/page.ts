import { afterEach, vi } from "vitest";
import "../examples/page.css";
import { paperBox, paperInBitmap } from "./paper.ts";
import { eventually } from "./wait.ts";

const DRAWING_WIDTH = 800;
const DRAWING_HEIGHT = 600;

type Point = readonly [x: number, y: number];

afterEach(() => {
  document.body.innerHTML = "";
  document.body.removeAttribute("style");
  localStorage.clear();
  vi.restoreAllMocks();
});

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

export function reduceMotion(): void {
  const real = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    query.includes("prefers-reduced-motion")
      ? ({ matches: true, media: query } as MediaQueryList)
      : real(query),
  );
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

export function fire(
  canvas: HTMLCanvasElement,
  type: string,
  x: number,
  y: number,
  init: PointerEventInit = {},
  size: { width: number; height: number } = { width: DRAWING_WIDTH, height: DRAWING_HEIGHT },
): void {
  const rect = paperBox(canvas);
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

export function key(init: KeyboardEventInit, target: EventTarget = document.body): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

type Rgba = readonly [r: number, g: number, b: number, a: number];
const SAMPLE_REACH = 4;

export function around(canvas: HTMLCanvasElement, x: number, y: number): Rgba[] {
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const paper = paperInBitmap(canvas);
  const pixelsPerUnit = paper.width / DRAWING_WIDTH;
  const size = Math.round(2 * SAMPLE_REACH * pixelsPerUnit);
  const left = Math.round(paper.left + (x - SAMPLE_REACH) * pixelsPerUnit);
  const top = Math.round(paper.top + (y - SAMPLE_REACH) * pixelsPerUnit);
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

export function pixel(canvas: HTMLCanvasElement, fx: number, fy: number) {
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const paper = paperInBitmap(canvas);
  const [r, g, b, a] = ctx.getImageData(
    Math.round(paper.left + paper.width * fx),
    Math.round(paper.top + paper.height * fy),
    1,
    1,
  ).data as unknown as [number, number, number, number];
  return [r, g, b, a] as const;
}

export const appCanvas = (root: ParentNode = document) =>
  uncaptured($<HTMLCanvasElement>(".p2d-app-canvas", root));

export async function openDialog(trigger: string) {
  $<HTMLButtonElement>(trigger).click();
  const dialog = await eventually(() => {
    const found = document.querySelector("dialog.p2d-dialog");
    if (!found) throw new Error("the dialog is not open yet");
    return found;
  });
  for (const animation of dialog.getAnimations()) animation.finish();
  return appCanvas(dialog);
}

export const shapesIn = (text: string | null) =>
  Object.keys(JSON.parse(text ?? "{}").shapes ?? {}).length;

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
