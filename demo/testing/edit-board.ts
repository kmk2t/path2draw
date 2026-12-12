// A drawing with editTool on a canvas of the page, driven by synthetic pointer events, for the tests of
// the edit example page: what the tool does is read back through the public entry (the path data and the
// transform of the shapes, the saved drawing, the undo history, the pixels of the canvas).
import { type Drawing, draw, type EditToolOptions, editTool, type PathStyle } from "path2draw";
import { afterEach, expect } from "vitest";
import { absoluteD, readD } from "./path-d.ts";

export type XY = readonly [number, number];
export type Who = "mouse" | "pen" | "touch";
export type Matrix = readonly [number, number, number, number, number, number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export interface Input {
  who?: Who;
  time?: number;
}

export const LINE: PathStyle = {
  strokeStyle: "#111111",
  lineWidth: 4,
  lineCap: "round",
  lineJoin: "round",
};
export const RECT_STYLE: PathStyle = { strokeStyle: "#111111", lineWidth: 4, fillStyle: "#cccccc" };

export type Spec =
  | { d: string; style?: PathStyle; transform?: Matrix }
  | {
      /** The points of a pen stroke saved by an earlier version: x, y, x, y, ... */
      points: number[];
      pressures?: number[];
      style?: PathStyle;
      transform?: Matrix;
    };

export const path = (d: string, more: Partial<Extract<Spec, { d: string }>> = {}): Spec => ({
  d,
  ...more,
});
export const stroke = (points: number[], more: { pressures?: number[]; transform?: Matrix } = {}) =>
  ({ points, ...more }) as Spec;

export const white = (rgb: readonly number[]): boolean => rgb.every((v) => v > 235);
export const bluish = ([r, , b]: readonly number[]): boolean => (b as number) - (r as number) > 60;
export const reddish = ([r, , b]: readonly number[]): boolean => (r as number) - (b as number) > 60;

const LONG_AFTER_ANY_PRESS_MS = 5000;
const SIZE = { width: 800, height: 600 };

const boards: Drawing[] = [];
afterEach(() => {
  for (const drawing of boards.splice(0)) drawing.destroy();
});

export interface BoardOptions {
  /** Drawing units per CSS pixel: 2 shows the 800 wide drawing 400 pixels wide */
  unitsPerPixel?: number;
  tool?: EditToolOptions;
  /** The index of the shape to select from the start */
  selected?: number;
  /** A saved drawing to start from, instead of `shapes` */
  data?: unknown;
}

export function editBoard(shapes: readonly Spec[], options: BoardOptions = {}) {
  const units = options.unitsPerPixel ?? 2;
  const picked: (Path2D | null)[] = [];
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${SIZE.width / units}px;height:${SIZE.height / units}px`;
  canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
  document.body.append(canvas);
  const savedShapes = Object.fromEntries(
    shapes.map((spec, i) => {
      const id = `s${i}`;
      const common = { id, z: `a${i + 1}`, style: spec.style ?? LINE };
      const more = spec.transform ? { transform: spec.transform } : {};
      return [
        id,
        "d" in spec
          ? { type: "path", ...common, d: spec.d, ...more }
          : {
              type: "stroke",
              ...common,
              points: spec.points,
              ...(spec.pressures ? { pressures: spec.pressures } : {}),
              ...more,
            },
      ];
    }),
  );
  const drawing = draw(canvas, {
    data: (options.data ?? {
      schema: 1,
      ...SIZE,
      background: "#fff",
      shapes: savedShapes,
    }) as never,
    tool: editTool({ onSelect: (p) => picked.push(p), ...options.tool }),
  });
  boards.push(drawing);
  if (options.selected !== undefined) drawing.select(drawing.paths[options.selected] as Path2D);

  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  const pixelsPerUnit = () => canvas.width / SIZE.width;
  let now = 0;

  const fire = (type: string, [x, y]: XY, { who = "mouse", time = now }: Input = {}): void => {
    const rect = canvas.getBoundingClientRect();
    const event = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      isPrimary: true,
      pointerType: who,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      ...(who === "pen" ? { pressure: type === "pointerup" ? 0 : 0.5 } : {}),
      clientX: rect.left + x / units,
      clientY: rect.top + y / units,
    });
    Object.defineProperty(event, "timeStamp", { value: time });
    canvas.dispatchEvent(event);
  };
  const down = (where: XY, input: Input = {}): void => {
    now = input.time ?? now + LONG_AFTER_ANY_PRESS_MS;
    fire("pointerdown", where, { ...input, time: now });
  };
  const move = (where: XY, input: Input = {}): void => {
    if (input.time !== undefined) now = input.time;
    fire("pointermove", where, { ...input, time: now });
  };
  const up = (where: XY, input: Input = {}): void => {
    if (input.time !== undefined) now = input.time;
    fire("pointerup", where, { ...input, time: now });
  };
  const tap = (where: XY, input: Input = {}): void => {
    down(where, input);
    up(where, input);
  };
  const dragFrom = (from: XY, to: XY, input: Input = {}): void => {
    down(from, input);
    move(to, input);
    up(to, input);
  };
  const pressTwice = (
    where: XY,
    { second = where, after = 100, ...input }: Input & { second?: XY; after?: number } = {},
  ): void => {
    tap(where, input);
    tap(second, { ...input, time: now + after });
  };
  const pressSoonAfter = (where: XY, input: Input & { after?: number } = {}): void =>
    tap(where, { ...input, time: now + (input.after ?? 100) });

  const pathOf = (i: number): Path2D => {
    const found = drawing.paths[i];
    if (!found) throw new Error(`no shape ${i}`);
    return found;
  };
  const d = (i = 0): string => drawing.get(pathOf(i))?.d ?? "";
  const matrix = (i = 0): number[] => {
    const m = drawing.get(pathOf(i))?.transform as DOMMatrix;
    return [m.a, m.b, m.c, m.d, m.e, m.f];
  };
  const isMoved = (i = 0): boolean => matrix(i).some((n, k) => n !== IDENTITY[k]);
  /** The shapes of the saved drawing (the points of a stroke are only there) */
  const saved = (i = 0) => {
    const all = JSON.parse(JSON.stringify(drawing.toJSON())).shapes as Record<
      string,
      { z: string; points?: number[]; pressures?: number[]; style: PathStyle; type: string }
    >;
    const sorted = Object.values(all).sort((p, q) => (p.z < q.z ? -1 : 1));
    return sorted[i] as (typeof sorted)[number];
  };
  const selected = (): number | null =>
    drawing.selected ? drawing.paths.indexOf(drawing.selected) : null;
  /** How many undo steps there are (undoes them all and redoes them) */
  const steps = (): number => {
    let count = 0;
    while (drawing.canUndo) {
      drawing.undo();
      count++;
    }
    for (let i = 0; i < count; i++) drawing.redo();
    return count;
  };

  const paint = (): void => drawing.redraw();
  const pixelAt = (x: number, y: number): [number, number, number] => {
    const k = pixelsPerUnit();
    const { data } = ctx.getImageData(Math.round(x * k), Math.round(y * k), 1, 1);
    return [data[0] as number, data[1] as number, data[2] as number];
  };
  const anyPixelAround = (
    x: number,
    y: number,
    test: (rgb: readonly number[]) => boolean,
    sideways = 1,
  ): boolean => {
    const k = pixelsPerUnit();
    const { data } = ctx.getImageData(
      Math.round(x * k) - sideways,
      Math.round(y * k) - 1,
      2 * sideways + 1,
      3,
    );
    for (let i = 0; i < data.length; i += 4) {
      if (test([data[i] as number, data[i + 1] as number, data[i + 2] as number])) return true;
    }
    return false;
  };
  /** A handle is a white disc with a ring in the color of the tool */
  const handleAt = (x: number, y: number, ring = bluish, radiusPx = 5, repaint = true): boolean => {
    if (repaint) paint();
    if (!white(pixelAt(x, y))) return false;
    const r = radiusPx * units;
    return [0, 1, 2, 3, 4, 5, 6, 7].some((i) => {
      const angle = (i * Math.PI) / 4;
      return anyPixelAround(x + r * Math.cos(angle), y + r * Math.sin(angle), ring);
    });
  };
  /** The chosen point is filled with the color */
  const chosenHandleAt = (x: number, y: number): boolean => {
    paint();
    return bluish(pixelAt(x, y));
  };
  const shareOfLineInColor = (from: XY, to: XY, color = bluish): number => {
    paint();
    const samples = 80;
    let inColor = 0;
    for (let i = 0; i <= samples; i++) {
      const x = from[0] + ((to[0] - from[0]) * i) / samples;
      const y = from[1] + ((to[1] - from[1]) * i) / samples;
      if (anyPixelAround(x, y, color)) inColor += 1;
    }
    return inColor / (samples + 1);
  };
  /** Whether the dashed frame is on the four sides of `box`; throws when it is on some sides only */
  const dashedFrameAround = (
    box: { left: number; top: number; right: number; bottom: number },
    color = bluish,
  ): boolean => {
    const { left, top, right, bottom } = box;
    const inset = 12 * units;
    const sides: [XY, XY][] = [
      [
        [left + inset, top],
        [right - inset, top],
      ],
      [
        [left + inset, bottom],
        [right - inset, bottom],
      ],
      [
        [left, top + inset],
        [left, bottom - inset],
      ],
      [
        [right, top + inset],
        [right, bottom - inset],
      ],
    ];
    const shares = sides.map(([from, to]) => shareOfLineInColor(from, to, color));
    const dashedOnEverySide = shares.every((share) => share > 0.3 && share < 0.97);
    const onNoSide = shares.every((share) => share === 0);
    if (!dashedOnEverySide && !onNoSide) throw new Error(`a frame on some sides only: ${shares}`);
    return dashedOnEverySide;
  };
  /** The radii of the circles the tool draws at a redraw: the handles (5 pixels) and the control points (3.5) */
  const handleCounts = (): { nodes: number; controls: number } => {
    const radii: number[] = [];
    const arc = ctx.arc;
    ctx.arc = (...args: Parameters<CanvasRenderingContext2D["arc"]>) => {
      radii.push(args[2]);
      arc.apply(ctx, args);
    };
    try {
      paint();
    } finally {
      ctx.arc = arc;
    }
    const near = (r: number) => radii.filter((c) => Math.abs(c - r) < 1e-6).length;
    return { nodes: near(5 * units), controls: near(3.5 * units) };
  };

  return {
    drawing,
    canvas,
    picked,
    unitsPerPixel: units,
    down,
    move,
    up,
    tap,
    drag: dragFrom,
    pressTwice,
    pressSoonAfter,
    d,
    matrix,
    isMoved,
    saved,
    selected,
    steps,
    paint,
    pixelAt,
    anyPixelAround,
    handleAt,
    chosenHandleAt,
    shareOfLineInColor,
    dashedFrameAround,
    handleCounts,
    pathOf,
  };
}

export type Board = ReturnType<typeof editBoard>;

/** The path data `d` of a shape that has the transform `m`, as the canvas shows it (no arcs) */
function shownWith(d: string, m: readonly number[]): string {
  const [a, b, c, dd, e, f] = m as [number, number, number, number, number, number];
  if (m.every((n, k) => n === IDENTITY[k])) return d;
  return readD(d)
    .map(([letter, ...n]) => {
      if (letter === "A") {
        // Only a move and a scale: the radii scale, the flags stay
        const [rx, ry, turn, large, sweep, x, y] = n as [
          number,
          number,
          number,
          number,
          number,
          number,
          number,
        ];
        const end = [a * x + c * y + e, b * x + dd * y + f];
        return `A${[rx * Math.hypot(a, b), ry * Math.hypot(c, dd), turn, large, sweep, ...end].join(" ")}`;
      }
      const moved = n.flatMap((x, k) =>
        k % 2 ? [] : [a * x + c * (n[k + 1] as number) + e, b * x + dd * (n[k + 1] as number) + f],
      );
      return letter + moved.join(" ");
    })
    .join("");
}

/**
 * The path data of shape `i` is `expected`, written in any way: both are read as absolute commands.
 * `d` of a shape that was moved is as the canvas shows it, so `expected` (in the shape's own
 * coordinates) gets the transform of the shape first.
 */
export const sameD = (b: Board, expected: string, i = 0): void =>
  expect(absoluteD(b.d(i))).toBe(absoluteD(shownWith(expected, b.matrix(i))));

/** The commands of path data, one per string, in absolute form */
export const tokensOf = (d: string): string[] => d.match(/[a-zA-Z][^a-zA-Z]*/g) ?? [];
export const lettersOf = (d: string): string =>
  tokensOf(d)
    .map((t) => t[0])
    .join("");
export const numbersOf = (token: string): number[] => token.slice(1).split(" ").map(Number);
export const changedTokens = (before: string, after: string): number[] =>
  tokensOf(after).flatMap((t, i) => (t === tokensOf(before)[i] ? [] : [i]));

/**
 * Which points of a pen stroke saved by an earlier version are its handles, by the rule in the
 * reference: the points that keep its shape (Ramer-Douglas-Peucker, tolerance of half the line
 * width, at least 2), every point for a short stroke that is not dense, and 40 at most. The tests
 * look for a handle at each of them on the canvas.
 */
export function handlePointsOf(points: readonly number[], lineWidth: number): number[] {
  const count = points.length / 2;
  const everyPoint = Array.from({ length: count }, (_, i) => i);
  if (count < 3) return everyPoint;
  const distanceToChord = (i: number, from: number, to: number): number => {
    const [px, py, ax, ay, bx, by] = [
      points[i * 2],
      points[i * 2 + 1],
      points[from * 2],
      points[from * 2 + 1],
      points[to * 2],
      points[to * 2 + 1],
    ] as number[] as [number, number, number, number, number, number];
    const [dx, dy] = [bx - ax, by - ay];
    const length2 = dx * dx + dy * dy;
    const along = length2
      ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length2))
      : 0;
    return Math.hypot(px - (ax + along * dx), py - (ay + along * dy));
  };
  const keeping = (tolerance: number): number[] => {
    const last = count - 1;
    const kept = [0, last];
    const spans: [number, number][] = [[0, last]];
    for (const [from, to] of spans) {
      let farthest = tolerance;
      let farthestIndex = -1;
      for (let i = from + 1; i < to; i++) {
        const distance = distanceToChord(i, from, to);
        if (distance > farthest) {
          farthest = distance;
          farthestIndex = i;
        }
      }
      if (farthestIndex >= 0) {
        kept.push(farthestIndex);
        spans.push([from, farthestIndex], [farthestIndex, to]);
      }
    }
    return kept.sort((a, b) => a - b);
  };
  let tolerance = Math.max(2, lineWidth / 2);
  let kept = keeping(tolerance);
  if (count <= 60) return kept.length * 2 <= count ? kept : everyPoint;
  while (kept.length > 40) {
    tolerance *= 1.5;
    kept = keeping(tolerance);
  }
  return kept;
}

/** A line of 200 points as a mouse draws it, a wave over the drawing */
export function wave(count: number): number[] {
  const points: number[] = [];
  for (let i = 0; i < count; i++) {
    points.push(60 + (680 * i) / (count - 1), 300 + 90 * Math.sin((i / (count - 1)) * 9));
  }
  return points;
}
