import { afterEach, vi } from "vitest";

/**
 * The page of docs/snippets/quick-start.html, without its script: the examples of the README and
 * of docs/recipes.md run in it (quick-start.browser.test.ts checks that it is that page).
 */
export const QUICK_START_PAGE = `<canvas id="board" style="width: 400px; aspect-ratio: 4 / 3; border: 1px solid #ccc"></canvas>
<p>
  <button type="button" id="pen">Pen</button>
  <button type="button" id="eraser">Eraser</button>
  <button type="button" id="undo">Undo</button>
  <button type="button" id="redo">Redo</button>
  <button type="button" id="clear">Clear</button>
</p>`;

const DRAWING_WIDTH = 800;
const DRAWING_HEIGHT = 600;
const SAMPLE_REACH = 4;

type Point = readonly [x: number, y: number];
type Rgba = readonly [r: number, g: number, b: number, a: number];

afterEach(() => {
  document.body.innerHTML = "";
  localStorage.clear();
  vi.restoreAllMocks();
});

export const board = () =>
  (document.querySelector("#board") ?? document.querySelector("canvas")) as HTMLCanvasElement;
export const button = (id: string) => document.querySelector(`#${id}`) as HTMLButtonElement;
export const frames = async () => {
  for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
};

/** Puts the body of `html` (and the styles of its head) on the page. */
export function page(html = QUICK_START_PAGE) {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const styles = [...parsed.head.querySelectorAll("style")].map((s) => s.outerHTML).join("");
  document.body.style.margin = "0";
  document.body.innerHTML = styles + parsed.body.innerHTML;
  const canvas = board();
  if (canvas) uncaptured(canvas);
  return canvas;
}

/** Synthetic pointers cannot be captured. */
export function uncaptured(canvas: HTMLCanvasElement): HTMLCanvasElement {
  canvas.setPointerCapture = () => {};
  return canvas;
}

export function fire(type: string, x: number, y: number, init: PointerEventInit = {}): void {
  const canvas = board();
  const rect = canvas.getBoundingClientRect();
  canvas.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      isPrimary: true,
      pointerType: "mouse",
      button: 0,
      clientX: rect.left + x * (rect.width / DRAWING_WIDTH),
      clientY: rect.top + y * (rect.height / DRAWING_HEIGHT),
      ...init,
    }),
  );
}

export async function drag(points: readonly Point[], init: PointerEventInit = {}): Promise<void> {
  const [first, ...rest] = points as [Point, ...Point[]];
  fire("pointerdown", ...first, init);
  for (const p of rest) fire("pointermove", ...p, init);
  fire("pointerup", ...(points.at(-1) ?? first), init);
  await frames();
}

/** Presses a key on `target` and returns the event, to see whether the page took it. */
export function key(init: KeyboardEventInit, target: EventTarget = document.body): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

export function around(x: number, y: number): Rgba[] {
  const canvas = board();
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
export const red = ([r, g, b]: Rgba) => r > 150 && g < 100 && b < 100;
export const blue = ([r, , b]: Rgba) => b > 150 && r < 100;
export const orange = ([r, g, b]: Rgba) => r > 200 && g > 60 && g < 160 && b < 60;
export const isDark = (x: number, y: number) => around(x, y).some(dark);
export const isWhite = (x: number, y: number) => around(x, y).every(white);
