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

export const LINE_STYLE = {
  strokeStyle: "#111111",
  lineWidth: 6,
  lineCap: "round",
  lineJoin: "round",
} as const satisfies PathStyle;

export interface BoardOptions {
  shownWidth?: number;
  data?: ReturnType<Drawing["toJSON"]>;
  zoom?: ZoomGestures;
}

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
  let saved = JSON.stringify(drawing.shapes);
  drawing.onChange((change) => {
    if (Object.keys(change.shapes).length === 0) return;
    const now = JSON.stringify(drawing.shapes);
    if (!drawing.active && now !== saved) changes++;
    saved = now;
  });
  let added = 0;
  const add = (d: string, style: PathStyle): string => {
    const id = `shape-${++added}`;
    drawing.update([{ id, d, style }]);
    return id;
  };
  const lines = (ds: readonly string[], style: PathStyle = {}) =>
    drawing.update(
      ds.map((d) => ({ id: `shape-${++added}`, d, style: { ...LINE_STYLE, ...style } })),
    );
  const unitsPerPixel = WIDTH / shownWidth;

  const down = ([x, y]: Xy, init: PointerEventInit = {}) => fire(canvas, "pointerdown", x, y, init);
  const move = ([x, y]: Xy, init: PointerEventInit = {}) => fire(canvas, "pointermove", x, y, init);
  const up = ([x, y]: Xy, init: PointerEventInit = {}) => fire(canvas, "pointerup", x, y, init);

  function drag(init: PointerEventInit, ...points: Xy[]): void;
  function drag(...points: Xy[]): void;
  function drag(...args: (Xy | PointerEventInit)[]): void {
    const init = Array.isArray(args[0]) ? {} : (args.shift() as PointerEventInit);
    const [first, ...rest] = args as [Xy, ...Xy[]];
    down(first, init);
    for (const p of rest) move(p, init);
    up(rest.at(-1) ?? first, init);
  }

  const shapes = () => drawing.shapes.map((shape) => ({ ...shape, d: absoluteD(shape.d) }));
  const ds = () => shapes().map((shape) => shape.d);

  function image(): ImageData {
    drawing.redraw();
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  }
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
    add,
    line: (d: string, style: PathStyle = {}) => add(d, { ...LINE_STYLE, ...style }),
    lines,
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
    changes: () => changes,
    image,
    colorAt,
    pixel,
  };
}

export type Board = ReturnType<typeof board>;

export const linesNearTheLimit = (): string[] =>
  Array.from({ length: 2000 }, (_, i) => {
    const x = (i % 50) * 8;
    const y = Math.floor(i / 50) * 8;
    return `M${x} ${y}L${x + 6} ${y + 3}L${x + 2} ${y + 7}`;
  });

export const isWhite = ([r, g, b]: Rgb) => r > 240 && g > 240 && b > 240;
export const isBlack = ([r, g, b]: Rgb) => r < 60 && g < 60 && b < 60;
export const isRed = ([r, g, b]: Rgb) => r > 180 && g < 60 && b < 60;
export const isBlue = ([r, g, b]: Rgb) => r < 60 && g < 60 && b > 180;
