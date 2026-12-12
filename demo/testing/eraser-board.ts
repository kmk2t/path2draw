// A drawing of path2draw on a canvas of the test's own, driven with synthetic pointer events, for the
// tests of the tools that work on shapes (eraser, selection): what the drawing holds is read through
// `drawing.paths` and `drawing.get`, what it shows from the pixels of the canvas.

import { type Drawing, draw, type PathStyle, type Tool, type ZoomGestures } from "path2draw";
import { afterEach } from "vitest";
import { fire } from "./page.ts";
import { absoluteD } from "./path-d.ts";

export type Xy = [number, number];
export type Rgb = [number, number, number];

export const WIDTH = 800;
export const HEIGHT = 600;
const LEFT = 20;
const TOP = 30;

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const f of cleanup.splice(0).reverse()) f();
});

/** The look of a line of the old tests: black, 6 wide, round. */
export const LINE_STYLE = {
  strokeStyle: "#111111",
  lineWidth: 6,
  lineCap: "round",
  lineJoin: "round",
} as const satisfies PathStyle;

export interface BoardOptions {
  /** How wide the canvas is shown, in CSS pixels: 800 is one pixel to a unit. */
  shownWidth?: number;
  /** A drawing saved before (`toJSON`): the size and the shapes come from it. */
  data?: ReturnType<Drawing["toJSON"]>;
  zoom?: ZoomGestures;
}

/** A canvas of 800 by 600 units with a drawing on it. */
export function board(tool: Tool | null, { shownWidth = WIDTH, data, zoom }: BoardOptions = {}) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:${LEFT}px;top:${TOP}px;width:${shownWidth}px;aspect-ratio:${WIDTH}/${HEIGHT}`;
  document.body.append(canvas);
  canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
  const drawing = draw(canvas, {
    ...(data ? { data } : { width: WIDTH, height: HEIGHT, background: "#ffffff" }),
    maxPixelRatio: 1,
    tool,
    ...(zoom ? { zoom } : {}),
  });
  cleanup.push(() => {
    drawing.destroy();
    canvas.remove();
  });
  let changes = 0;
  drawing.addEventListener("change", () => changes++);
  const unitsPerPixel = WIDTH / shownWidth;

  const down = ([x, y]: Xy, init: PointerEventInit = {}) => fire(canvas, "pointerdown", x, y, init);
  const move = ([x, y]: Xy, init: PointerEventInit = {}) => fire(canvas, "pointermove", x, y, init);
  const up = ([x, y]: Xy, init: PointerEventInit = {}) => fire(canvas, "pointerup", x, y, init);

  /** Presses at the first point, moves through the others and releases at the last. */
  function drag(init: PointerEventInit, ...points: Xy[]): void;
  function drag(...points: Xy[]): void;
  function drag(...args: (Xy | PointerEventInit)[]): void {
    const init = Array.isArray(args[0]) ? {} : (args.shift() as PointerEventInit);
    const [first, ...rest] = args as [Xy, ...Xy[]];
    down(first, init);
    for (const p of rest) move(p, init);
    up(rest.at(-1) ?? first, init);
  }

  /** The shapes of the drawing from the bottom, as the drawing says they are. */
  const shapes = () =>
    drawing.paths.map((path) => {
      const info = drawing.get(path);
      if (!info) throw new Error("a path of drawing.paths that drawing.get does not know");
      return { path, ...info, d: absoluteD(info.d) };
    });
  const ds = () => shapes().map((shape) => shape.d);

  /** What the canvas shows now (the redraw is made at once, not on the next frame). */
  function image(): ImageData {
    drawing.redraw();
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  }
  /** The color at a point of the drawing (units). */
  function colorAt(at: ImageData, x: number, y: number): Rgb {
    const px = Math.round(x / unitsPerPixel);
    const py = Math.round(y / unitsPerPixel);
    const i = (py * at.width + px) * 4;
    return [at.data[i] as number, at.data[i + 1] as number, at.data[i + 2] as number];
  }
  const pixel = (x: number, y: number) => colorAt(image(), x, y);

  return {
    drawing,
    canvas,
    unitsPerPixel,
    /** Adds a shape (path data) with `style` as it is given. */
    add: (d: string, style: PathStyle) => drawing.add(d, style),
    /** Adds a shape with the style of a line of the old tests, and what `style` changes of it. */
    line: (d: string, style: PathStyle = {}) => drawing.add(d, { ...LINE_STYLE, ...style }),
    down,
    move,
    up,
    drag,
    tap: (at: Xy, init: PointerEventInit = {}) => {
      down(at, init);
      up(at, init);
    },
    shapes,
    ds,
    /** How many times the drawing changed (one for each undo step written). */
    changes: () => changes,
    image,
    colorAt,
    pixel,
  };
}

export type Board = ReturnType<typeof board>;

export const isWhite = ([r, g, b]: Rgb) => r > 240 && g > 240 && b > 240;
export const isBlack = ([r, g, b]: Rgb) => r < 60 && g < 60 && b < 60;
export const isRed = ([r, g, b]: Rgb) => r > 180 && g < 60 && b < 60;
export const isBlue = ([r, g, b]: Rgb) => r < 60 && g < 60 && b > 180;
