import {
  type FakeStore,
  fakeStore,
  type Matrix,
  type Patch,
  type Scene,
  type Shape,
  withPatches,
} from "./fake-store.ts";
import {
  type Drag,
  type Env,
  type Hit,
  pressTool,
  type Sample,
  sample,
  toolParts,
} from "./tool.ts";

export type Who = "mouse" | "pen" | "touch";
export type XY = readonly [number, number];
export type AnyShape = Shape & { d?: string; points?: number[]; pressures?: number[] };

export interface Input {
  who?: Who;
  time?: number;
  shiftKey?: boolean;
}

export const LONG_AFTER_ANY_PRESS_MS = 5000;

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

const isTap = (points: readonly number[] | null): points is readonly number[] =>
  !!points?.every((n, i) => n === points[i % 2]);

function polylineOfStroke(points: readonly number[]): Path2D {
  const path = new Path2D();
  for (let i = 0; i + 1 < points.length; i += 2) {
    if (i === 0) path.moveTo(points[0] as number, points[1] as number);
    else path.lineTo(points[i] as number, points[i + 1] as number);
  }
  return path;
}

export function canvasHit(): Hit {
  const ctx = new OffscreenCanvas(1, 1).getContext("2d") as OffscreenCanvasRenderingContext2D;
  const test = (shape: Shape, x: number, y: number, tolerance = 0): boolean => {
    const {
      strokeStyle,
      fillStyle,
      lineWidth = 1,
      lineCap = "butt",
      lineJoin = "miter",
    } = shape.style;
    const [a, b, c, d] = shape.transform ?? IDENTITY;
    const scale = Math.sqrt(Math.abs(a * d - b * c)) || 1;
    const reach = tolerance / scale;
    const points = shape.type === "stroke" ? shape.points : null;
    if (isTap(points)) {
      const [lx, ly] = local(shape.transform ?? IDENTITY, x, y);
      return (
        !!strokeStyle &&
        Math.hypot(lx - (points[0] as number), ly - (points[1] as number)) <= lineWidth / 2 + reach
      );
    }
    const path = points ? polylineOfStroke(points) : new Path2D((shape as { d: string }).d);
    ctx.save();
    try {
      ctx.setTransform(...(shape.transform ?? IDENTITY));
      if (strokeStyle) {
        ctx.lineWidth = lineWidth + reach * 2;
        ctx.lineCap = lineCap;
        ctx.lineJoin = lineJoin;
        if (ctx.isPointInStroke(path, x, y)) return true;
      }
      if (fillStyle) {
        if (ctx.isPointInPath(path, x, y, shape.style.fillRule ?? "nonzero")) return true;
        if (tolerance > 0) {
          ctx.lineWidth = reach * 2;
          ctx.lineJoin = "round";
          if (ctx.isPointInStroke(path, x, y)) return true;
        }
      }
      return false;
    } finally {
      ctx.restore();
    }
  };
  return {
    test,
    pick(scene, x, y, tolerance) {
      return Object.values(scene.shapes)
        .filter((shape) => !shape.hidden && !shape.locked)
        .sort((p, q) => (p.z < q.z ? 1 : -1))
        .find((shape) => test(shape, x, y, tolerance));
    },
  };
}

function paintShapes(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const shapes = Object.values(scene.shapes)
    .filter((shape) => !shape.hidden)
    .sort((p, q) => (p.z < q.z ? -1 : 1));
  for (const shape of shapes) {
    const {
      strokeStyle,
      fillStyle,
      lineWidth = 1,
      lineCap = "butt",
      lineJoin = "miter",
    } = shape.style;
    const path =
      shape.type === "stroke"
        ? polylineOfStroke(shape.points)
        : new Path2D((shape as { d: string }).d);
    ctx.save();
    ctx.transform(...(shape.transform ?? IDENTITY));
    const points = shape.type === "stroke" ? shape.points : null;
    if (strokeStyle && isTap(points)) {
      ctx.fillStyle = strokeStyle;
      ctx.beginPath();
      ctx.arc(points[0] as number, points[1] as number, lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill(path, shape.style.fillRule ?? "nonzero");
    }
    if (strokeStyle) {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = shape.type === "stroke" ? "round" : lineCap;
      ctx.lineJoin = lineJoin;
      ctx.stroke(path);
    }
    ctx.restore();
  }
}

function local(matrix: readonly number[], x: number, y: number): [number, number] {
  const [a, b, c, d, e, f] = matrix as [number, number, number, number, number, number];
  const det = a * d - b * c;
  const dx = x - e;
  const dy = y - f;
  return [(d * dx - c * dy) / det, (a * dy - b * dx) / det];
}

export const white = (rgb: readonly number[]): boolean => rgb.every((v) => v > 235);
export const bluish = ([r, , b]: readonly number[]): boolean => (b as number) - (r as number) > 60;
export const reddish = ([r, , b]: readonly number[]): boolean => (r as number) - (b as number) > 60;

export interface BoardOptions {
  shapes?: readonly Shape[];
  size?: { width: number; height: number };
  unitsPerPixel?: number;
  hit?: Hit;
  selected?: string | null;
  env?: Partial<Env>;
}

export function toolBoard(tool: unknown, options: BoardOptions = {}) {
  const size = options.size ?? { width: 800, height: 600 };
  const units = options.unitsPerPixel ?? 2;
  const store: FakeStore = fakeStore(options.shapes ?? [], size);
  let selected = options.selected ?? null;
  let draft: readonly Patch[] = [];
  const drafts: (readonly Patch[])[] = [];
  const selections: (string | null)[] = [];
  let redraws = 0;
  const env: Env = {
    store,
    hit: options.hit ?? canvasHit(),
    setDraft(patches) {
      draft = patches;
      drafts.push(patches);
    },
    select(id) {
      selected = id;
      selections.push(id);
    },
    selected: () => selected,
    unitsPerPixel: () => units,
    redraw: () => {
      redraws += 1;
    },
    handleOf: (id) => `${id}@${store.steps.length}`,
    ...options.env,
  };

  let now = 0;
  let drag: Drag | null = null;
  const at = ([x, y]: XY, { who = "mouse", time = now, shiftKey }: Input = {}): Sample =>
    sample(x, y, {
      pointerType: who,
      pressure: who === "pen" ? 0.5 : null,
      event: { timeStamp: time, pointerType: who, ...(shiftKey === undefined ? {} : { shiftKey }) },
    });
  const clearDraft = (): void => {
    if (draft.length > 0) env.setDraft([]);
  };

  const down = (where: XY, input: Input = {}): Drag | null => {
    now = input.time ?? now + LONG_AFTER_ANY_PRESS_MS;
    drag = pressTool(tool, at(where, { ...input, time: now }), env);
    if (!drag) clearDraft();
    return drag;
  };
  const move = (where: XY, input: Input = {}): void => {
    if (input.time !== undefined) now = input.time;
    drag?.move?.([at(where, { ...input, time: now })]);
  };
  const up = (where: XY, input: Input = {}): void => {
    if (input.time !== undefined) now = input.time;
    const ending = drag;
    drag = null;
    ending?.end?.(at(where, { ...input, time: now }));
    clearDraft();
  };
  const cancel = (): void => {
    const ending = drag;
    drag = null;
    ending?.cancel?.();
    clearDraft();
  };
  const tap = (where: XY, input: Input = {}): void => {
    down(where, input);
    up(where, input);
  };
  const drag2 = (from: XY, to: XY, input: Input = {}): void => {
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

  const shown = (): Scene => withPatches(store.getScene(), draft);
  const shapes = (): AnyShape[] => Object.values(store.getScene().shapes);
  const shape = (id?: string): AnyShape => {
    const found = id === undefined ? shapes()[0] : store.getScene().shapes[id];
    if (!found) throw new Error(`no shape ${id ?? ""}`);
    return found;
  };

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(size.width / units);
  canvas.height = Math.round(size.height / units);
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  const paint = (): void => {
    ctx.resetTransform();
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(1 / units, 0, 0, 1 / units, 0, 0);
    paintShapes(ctx, shown());
    ctx.save();
    toolParts(tool).overlay?.(ctx, shown(), {
      selected: env.selected,
      unitsPerPixel: env.unitsPerPixel,
    });
    ctx.restore();
  };
  const pixelAt = (x: number, y: number): [number, number, number] => {
    const { data } = ctx.getImageData(Math.round(x / units), Math.round(y / units), 1, 1);
    return [data[0] as number, data[1] as number, data[2] as number];
  };
  const anyPixelAround = (
    x: number,
    y: number,
    test: (rgb: readonly number[]) => boolean,
    sideways = 1,
  ): boolean => {
    const left = Math.round(x / units) - sideways;
    const { data } = ctx.getImageData(left, Math.round(y / units) - 1, 2 * sideways + 1, 3);
    for (let i = 0; i < data.length; i += 4) {
      if (test([data[i] as number, data[i + 1] as number, data[i + 2] as number])) return true;
    }
    return false;
  };
  const handleAt = (x: number, y: number, ring = bluish, radiusPx = 5): boolean => {
    paint();
    if (!white(pixelAt(x, y))) return false;
    const r = radiusPx * units;
    return [0, 1, 2, 3, 4, 5, 6, 7].some((i) => {
      const angle = (i * Math.PI) / 4;
      return anyPixelAround(x + r * Math.cos(angle), y + r * Math.sin(angle), ring);
    });
  };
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

  return {
    store,
    env,
    drafts,
    selections,
    selected: () => selected,
    select(id: string | null) {
      selected = id;
    },
    redraws: () => redraws,
    active: () => drag !== null,
    unitsPerPixel: units,
    down,
    move,
    up,
    cancel,
    tap,
    drag: drag2,
    pressTwice,
    pressSoonAfter,
    shown,
    shapes,
    shape,
    canvas,
    ctx,
    paint,
    pixelAt,
    anyPixelAround,
    handleAt,
    chosenHandleAt,
    shareOfLineInColor,
    dashedFrameAround,
  };
}

export type ToolBoard = ReturnType<typeof toolBoard>;
