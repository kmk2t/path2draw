// Helpers of the input tests of the page "pen": a canvas with a drawing made by the public `draw`,
// synthetic pointers, and what a test reads back (pixels, the saved data).
import { type Drawing, type DrawOptions, draw } from "path2draw";
import { expect } from "vitest";
import { later } from "./ui.ts";

export type XY = readonly [number, number];
export type Rgba = [number, number, number, number];

export const LEFT = 20;
export const TOP = 30;
/** The canvas is shown at half the size of the 800 by 600 drawing. */
export const SHOWN = 400;
export const WIDTH = 800;
export const HEIGHT = 600;

export interface Pointer {
  pointerType: "mouse" | "pen" | "touch";
  pointerId: number;
  isPrimary: boolean;
  button: number;
  buttons: number;
}
export const mouse = (button = 0): Pointer => ({
  pointerType: "mouse",
  pointerId: 1,
  isPrimary: true,
  button,
  buttons: 1 << button,
});
export const pen: Pointer = {
  pointerType: "pen",
  pointerId: 7,
  isPrimary: true,
  button: 0,
  buttons: 1,
};
export const finger = (id: number, isPrimary: boolean): Pointer => ({
  pointerType: "touch",
  pointerId: id,
  isPrimary,
  button: 0,
  buttons: 1,
});

export function newCanvas(css = `width:${SHOWN}px;aspect-ratio:${WIDTH}/${HEIGHT}`) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:${LEFT}px;top:${TOP}px;${css}`;
  document.body.append(canvas);
  canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
  later(() => canvas.remove());
  return canvas;
}

export interface Board {
  canvas: HTMLCanvasElement;
  drawing: Drawing;
  /** Fires one pointer event at a point of the drawing (800 by 600 units, shown at half the size) */
  fire(type: string, at: XY, who?: Pointer, init?: PointerEventInit): PointerEvent;
  tap(at: XY, who?: Pointer): void;
  drag(from: XY, to: XY, who?: Pointer): void;
  /** Press, move through all the points, release at the last */
  stroke(points: readonly XY[], who?: Pointer): void;
  /** The "change" events seen so far: the number of shapes at each */
  changes: number[];
  /** The `select` events seen so far */
  selects: (Path2D | null)[];
  /** The color of a pixel of the canvas, at a point of the drawing, after a redraw */
  pixel(at: XY): Rgba;
  /** True if some pixel within `r` drawing units of the point is dark (a line is drawn there) */
  inked(at: XY, r?: number): boolean;
}

/** A canvas of the README's quick start (800 by 600 units shown at 400 by 300 CSS px) and a drawing on it. */
export function board(options: DrawOptions = {}, canvas = newCanvas()): Board {
  const drawing = draw(canvas, { width: WIDTH, height: HEIGHT, ...options });
  later(() => drawing.destroy());
  const changes: number[] = [];
  const selects: (Path2D | null)[] = [];
  drawing.addEventListener("change", () => changes.push(drawing.paths.length));
  drawing.addEventListener("select", () => selects.push(drawing.selected));
  const fire: Board["fire"] = (type, [x, y], who = mouse(), init = {}) => {
    const event = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      ...who,
      buttons: type === "pointerup" ? 0 : who.buttons,
      clientX: LEFT + (x * SHOWN) / WIDTH,
      clientY: TOP + (y * SHOWN) / WIDTH,
      ...init,
    });
    canvas.dispatchEvent(event);
    return event;
  };
  const stroke: Board["stroke"] = (points, who) => {
    const [first, ...rest] = points;
    if (!first) return;
    fire("pointerdown", first, who);
    for (const p of rest) fire("pointermove", p, who);
    fire("pointerup", rest.at(-1) ?? first, who);
  };
  const read = (x: number, y: number, w: number, h: number) => {
    drawing.redraw();
    const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    return ctx.getImageData(x, y, w, h).data;
  };
  return {
    canvas,
    drawing,
    fire,
    tap: (at, who) => stroke([at], who),
    drag: (from, to, who) => stroke([from, to], who),
    stroke,
    changes,
    selects,
    pixel([x, y]) {
      const k = canvas.width / WIDTH;
      const data = read(Math.round(x * k), Math.round(y * k), 1, 1);
      return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0, data[3] ?? 0];
    },
    inked([x, y], r = 1) {
      const k = canvas.width / WIDTH;
      const data = read(
        Math.round(x * k) - Math.ceil(r * k),
        Math.round(y * k) - Math.ceil(r * k),
        2 * Math.ceil(r * k) + 1,
        2 * Math.ceil(r * k) + 1,
      );
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]] as number[];
        if (
          (a as number) > 200 &&
          ((r as number) < 200 || (g as number) < 200 || (b as number) < 200)
        )
          return true;
      }
      return false;
    },
  };
}

/** Sets the time of an event as the browser would have given it (for two presses in a row). */
export function at(event: PointerEvent, time: number): PointerEvent {
  Object.defineProperty(event, "timeStamp", { value: time });
  return event;
}

export const frames = async (n = 3) => {
  for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r));
};

/** A `DOMMatrix` has no own properties, so `toEqual` on it compares nothing */
export const numbers = (m: DOMMatrix | undefined) => m && [m.a, m.b, m.c, m.d, m.e, m.f];
export const IDENTITY = [1, 0, 0, 1, 0, 0];

export function catches(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
}

export const RED: Rgba = [204, 51, 51, 255];
export const BLUE: Rgba = [51, 102, 204, 255];
export const NOTHING: Rgba = [0, 0, 0, 0];

/** Undoes every step, then redoes them all; returns how many steps there were. */
export function undoSteps(drawing: Drawing): number {
  let steps = 0;
  while (drawing.canUndo) {
    drawing.undo();
    steps++;
  }
  for (let i = 0; i < steps; i++) drawing.redo();
  return steps;
}

/** Undoes every step and returns how many there were. */
export function undoAll(drawing: Drawing): number {
  let steps = 0;
  while (drawing.canUndo) {
    drawing.undo();
    steps++;
  }
  return steps;
}

export interface SavedShape {
  id: string;
  type: "stroke" | "path";
  z: string;
  style: Record<string, unknown>;
  transform?: number[];
  d?: string;
  points?: number[];
  pressures?: number[];
  hidden?: boolean;
  locked?: boolean;
}
export interface Saved {
  schema: number;
  width: number;
  height: number;
  background?: string;
  shapes: Record<string, SavedShape>;
}
/** What `JSON.stringify(drawing)` writes, read back */
export const saved = (drawing: Drawing): Saved => JSON.parse(JSON.stringify(drawing)) as Saved;
export const shapesOf = (drawing: Drawing): SavedShape[] => Object.values(saved(drawing).shapes);

/** The bounds of a shape as `[x, y, width, height]` */
export function boxOf(drawing: Drawing, path: Path2D) {
  const rect = drawing.get(path)?.bounds;
  return rect && [rect.x, rect.y, rect.width, rect.height];
}

/** `expect(a).toEqual(near(b))` for numbers */
export const near = (x: number, y: number) => ({
  x: expect.closeTo(x, 6),
  y: expect.closeTo(y, 6),
});

/** The numbers of the path data `d` */
export const numbersIn = (d: string | undefined): number[] =>
  (d?.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
