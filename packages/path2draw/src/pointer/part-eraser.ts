import {
  arcToCubics,
  pointAt,
  quadToCubic,
  relativePathData,
  split,
  type Writable,
} from "../core/bezier.ts";
import type { Command } from "../core/commands.ts";
import {
  newShapeId,
  type Patch,
  type Shape,
  type StrokeShape,
  type Style,
  zBetween,
} from "../core/index.ts";
import { IDENTITY, scaleOf } from "../core/matrix.ts";
import { parsePathData } from "../core/parse.ts";
import { round, traceStroke } from "../core/stroke.ts";
import type { EraserToolOptions } from "./eraser.ts";
import { touchableFor } from "./hit.ts";
import {
  checkOptionalNumberOrFunction,
  defineTool,
  resolvePositiveOption,
  type Tool,
  type ToolFunction,
} from "./tool.ts";

type Line = number[];

type Seg = readonly number[];

type Chain = Seg[];

interface Target {
  rounded: Shape;
  left?: Chain[];
  patches?: Patch[];
}

function addRounded(line: Line, x: number, y: number): void {
  const rx = round(x);
  const ry = round(y);
  if (rx !== line.at(-2) || ry !== line.at(-1)) line.push(rx, ry);
}

const endsWhereItStarts = (line: Line): boolean =>
  line[0] === line.at(-2) && line[1] === line.at(-1);

function drawnCurveAsLine(shape: StrokeShape): Line {
  const line: Line = [];
  const to = (x: number, y: number): void => addRounded(line, x, y);
  traceStroke(
    {
      moveTo: to,
      lineTo: to,
      bezierCurveTo(ax, ay, bx, by, x, y) {
        const px = line.at(-2) as number;
        const py = line.at(-1) as number;
        const piecesAboutOneUnitLong = Math.ceil(Math.hypot(x - px, y - py));
        for (let i = 1; i <= piecesAboutOneUnitLong; i++) {
          const t = i / piecesAboutOneUnitLong;
          const u = 1 - t;
          const at = (p0: number, p1: number, p2: number, p3: number): number =>
            u * u * u * p0 + 3 * u * t * (u * p1 + t * p2) + t * t * t * p3;
          to(at(px, ax, bx, x), at(py, ay, by, y));
        }
      },
    },
    shape,
  );
  return line;
}

function chainOfLine(line: Line): Chain {
  const chain: Chain = [];
  for (let i = 0; i + 3 < line.length; i += 2) chain.push(line.slice(i, i + 4));
  return chain;
}

function chainsOf(commands: readonly Command[]): Chain[] {
  const chains: Chain[] = [];
  let chain: Chain | undefined;
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  const add = (seg: Seg): void => {
    if (!chain) {
      chain = [];
      chains.push(chain);
    }
    chain.push(seg);
    x = seg.at(-2) as number;
    y = seg.at(-1) as number;
  };
  for (const cmd of commands) {
    if (cmd[0] === "M") {
      chain = undefined;
      startX = x = cmd[1];
      startY = y = cmd[2];
    } else if (cmd[0] === "L") add([x, y, cmd[1], cmd[2]]);
    else if (cmd[0] === "Z") {
      if (x !== startX || y !== startY) add([x, y, startX, startY]);
      chain = undefined;
    } else if (cmd[0] === "A") {
      const [, rx, ry, rotation, large, sweep, toX, toY] = cmd;
      for (const cubic of arcToCubics(x, y, rx, ry, rotation, large, sweep, toX, toY)) add(cubic);
    } else {
      add(
        cmd[0] === "C"
          ? [x, y, cmd[1], cmd[2], cmd[3], cmd[4], cmd[5], cmd[6]]
          : quadToCubic(x, y, cmd[1], cmd[2], cmd[3], cmd[4]),
      );
    }
  }
  return chains;
}

function cuttableChains(shape: Shape): Chain[] {
  if (shape.type === "stroke") {
    const line = drawnCurveAsLine(shape);
    return line.length > 2 ? [chainOfLine(line)] : [];
  }
  return chainsOf(parsePathData(shape.d).commands);
}

const STROKE_KEYS = [
  "strokeStyle",
  "lineWidth",
  "lineCap",
  "lineJoin",
  "miterLimit",
  "lineDash",
  "lineDashOffset",
] as const;

function fillOnly(style: Style): Style {
  const fill = { ...style };
  for (const key of STROKE_KEYS) delete fill[key];
  return fill;
}

function outlineOnly({ fillStyle, fillRule, ...outline }: Style): Style {
  return outline;
}

function pathData(line: Line): string {
  const closed = endsWhereItStarts(line);
  const pointsBeforeZ = line.length - (closed ? 2 : 0);
  let d = "";
  for (let i = 0; i < pointsBeforeZ; i += 2) d += `${i ? "L" : "M"}${line[i]} ${line[i + 1]}`;
  return closed ? `${d}Z` : d;
}

type Xy = [number, number];

const startOf = (seg: Seg): Xy => seg.slice(0, 2) as Xy;
const endOf = (seg: Seg): Xy => seg.slice(-2) as Xy;

const closedChain = (chain: Chain): boolean => {
  const [x, y] = startOf(chain[0] as Seg).map(round);
  const [endX, endY] = endOf(chain.at(-1) as Seg).map(round);
  return x === endX && y === endY;
};

function geometryOf(chain: Chain, isStroke: boolean): { points: Line } | { d: string } | null {
  const first = chain[0] as Seg;
  if (chain.every((seg) => seg.length === 4)) {
    const line: Line = [];
    addRounded(line, first[0] as number, first[1] as number);
    for (const seg of chain) addRounded(line, seg[2] as number, seg[3] as number);
    if (line.length <= 2) return null;
    return isStroke ? { points: line } : { d: pathData(line) };
  }
  const commands: Writable[] = [["M", ...startOf(first)]];
  for (const seg of chain) {
    commands.push([seg.length === 4 ? "L" : "C", ...seg.slice(2)] as unknown as Writable);
  }
  if (closedChain(chain)) commands.push(["Z"]);
  return { d: relativePathData(commands) };
}

const SAMPLES = 16;
const T_STEP = 0.001;

const NO_RANGES: [number, number][] = [];

function insideRanges(seg: Seg, cx: number, cy: number, radius: number): [number, number][] {
  if (seg.length === 4) {
    const px = seg[0] as number;
    const py = seg[1] as number;
    const dx = (seg[2] as number) - px;
    const dy = (seg[3] as number) - py;
    const fx = px - cx;
    const fy = py - cy;
    const a = dx * dx + dy * dy;
    const b = fx * dx + fy * dy;
    const rootOrNaNIfTheSideMisses = Math.sqrt(b * b - a * (fx * fx + fy * fy - radius * radius));
    const from = (-b - rootOrNaNIfTheSideMisses) / a;
    const to = (-b + rootOrNaNIfTheSideMisses) / a;
    return from < 1 && to > 0 ? [[Math.max(from, 0), Math.min(to, 1)]] : NO_RANGES;
  }
  const near = (t: number): boolean => {
    const [x, y] = pointAt(seg, t);
    return Math.hypot(x - cx, y - cy) <= radius;
  };
  const ranges: [number, number][] = [];
  let was = near(0);
  let from = 0;
  for (let i = 1; i <= SAMPLES; i++) {
    const is = near(i / SAMPLES);
    if (is === was) continue;
    let lo = (i - 1) / SAMPLES;
    let hi = i / SAMPLES;
    while (hi - lo > T_STEP) {
      const mid = (lo + hi) / 2;
      if (near(mid) === was) lo = mid;
      else hi = mid;
    }
    if (is) from = lo;
    else ranges.push([from, hi]);
    was = is;
  }
  if (was) ranges.push([from, 1]);
  return ranges;
}

function partOf(seg: Seg, lo: number, hi: number): Seg {
  let part = seg;
  if (lo > 0) part = split(part, lo)[1];
  if (hi < 1) part = split(part, (hi - lo) / (1 - lo))[0];
  return part;
}

const boxes = new WeakMap<Chain, [number, number, number, number]>();

function reachesChain(chain: Chain, cx: number, cy: number, radius: number): boolean {
  let box = boxes.get(chain);
  if (!box) {
    const computed: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const seg of chain) {
      for (let i = 0; i < seg.length; i++) {
        const v = seg[i] as number;
        const minIdx = i % 2;
        const maxIdx = minIdx + 2;
        computed[minIdx] = Math.min(computed[minIdx] as number, v);
        computed[maxIdx] = Math.max(computed[maxIdx] as number, v);
      }
    }
    boxes.set(chain, computed);
    box = computed;
  }
  const [x0, y0, x1, y1] = box;
  return cx + radius >= x0 && cx - radius <= x1 && cy + radius >= y0 && cy - radius <= y1;
}

function cutWithCircle(chain: Chain, cx: number, cy: number, radius: number): Chain[] | null {
  if (!reachesChain(chain, cx, cy, radius)) return null;
  const parts: Chain[] = [];
  let run: Chain = [];
  let startKept = true;
  let touched = false;
  let notCopiedFrom = 0;
  for (let i = 0; i < chain.length; i++) {
    const seg = chain[i] as Seg;
    const ranges = insideRanges(seg, cx, cy, radius);
    if (!ranges.length) continue;
    touched = true;
    run = run.concat(chain.slice(notCopiedFrom, i));
    notCopiedFrom = i + 1;
    if (i === 0 && (ranges[0] as [number, number])[0] <= 0) startKept = false;
    let from = 0;
    for (const [lo, hi] of ranges) {
      if (lo > from) run.push(partOf(seg, from, lo));
      if (run.length) parts.push(run);
      run = [];
      from = hi;
    }
    if (from < 1) run.push(partOf(seg, from, 1));
  }
  if (!touched) return null;
  run = run.concat(chain.slice(notCopiedFrom));
  if (run.length) {
    if (parts[0] && startKept && closedChain(chain)) parts[0] = run.concat(parts[0]);
    else parts.push(run);
  }
  return parts;
}

function fillCoversNothing(shape: Shape): boolean {
  const offsets: [number, number][] = [];
  let origin: [number, number] | undefined;
  for (const chain of cuttableChains(shape))
    for (const seg of chain)
      for (let i = 0; i + 1 < seg.length; i += 2) {
        const x = seg[i] as number;
        const y = seg[i + 1] as number;
        origin ??= [x, y];
        offsets.push([x - origin[0], y - origin[1]]);
      }
  let [dx, dy] = [0, 0];
  for (const [x, y] of offsets) if (Math.hypot(x, y) > Math.hypot(dx, dy)) [dx, dy] = [x, y];
  const length = Math.hypot(dx, dy);
  return (
    length === 0 || offsets.every(([x, y]) => Math.abs(dx * y - dy * x) / length <= FLAT_TOLERANCE)
  );
}

const FLAT_TOLERANCE = 1e-6;

function patchesThatLeave(chains: Chain[], shape: Shape, shapes: readonly Shape[]): Patch[] {
  const geometries = chains.flatMap((chain) => geometryOf(chain, shape.type === "stroke") ?? []);
  const [first, ...others] = geometries;
  const { pressures, ...shapeWithoutPressures } = shape as Shape & { pressures?: number[] };
  // Each piece would turn into the whole of the other form
  const aMorph = shape.type === "path" && shape.motion?.type === "morph";
  const { motion: _motion, ...still } = shapeWithoutPressures as typeof shapeWithoutPressures & {
    motion?: unknown;
  };
  const kept = aMorph ? still : shapeWithoutPressures;
  let z = shape.z;
  let nextZAbove: string | null = null;
  for (const s of shapes)
    if (s.z > z && (nextZAbove === null || s.z < nextZAbove)) nextZAbove = s.z;
  const put = (geometry: object, style = shape.style): Patch => {
    z = zBetween(z, nextZAbove);
    return {
      op: "put",
      shape: {
        ...kept,
        ...geometry,
        style,
        id: newShapeId(),
        z,
      } as Shape,
    };
  };
  if (shape.style.fillStyle !== undefined && !fillCoversNothing(shape)) {
    const outline = outlineOnly(shape.style);
    const style = fillOnly(shape.style);
    const ends = shape.type === "path" && shape.motion?.type === "morph" ? shape.motion : undefined;
    return [
      ends?.style
        ? // Or the line would come back with the other form
          {
            op: "put",
            shape: { ...shape, style, motion: { ...ends, style: fillOnly(ends.style) } } as Shape,
          }
        : { op: "update", id: shape.id, props: { style } },
      ...geometries.map((geometry) => put(geometry, outline)),
    ];
  }
  if (!first) return [{ op: "delete", id: shape.id }];
  return [
    aMorph && others.length
      ? { op: "put", shape: { ...kept, ...first } as Shape }
      : {
          op: "update",
          id: shape.id,
          props: { ...first, ...(pressures && { pressures: null }) },
        },
    ...others.map((geometry) => put(geometry)),
  ];
}

/**
 * Erases the part of a line that it touches, and leaves the rest: a line erased in the middle
 * becomes two shapes. It cuts freehand strokes and outlines made of straight lines (a rectangle
 * becomes an open line), curves and arcs (`C`, `Q` and `A`: what is left of a curve keeps its
 * shape, and is written with relative `c` commands). A fill is never erased: the shape keeps it
 * whole without its line, and what is left of the outline goes just over it as shapes without a
 * fill. A shape with only a fill is left as it is. A fill that covers nothing (all the points of
 * the shape are on one straight line) does not count. A text or an image is removed whole. One drag is one
 * undo step, written when the pointer is released. Without options its radius is 8 drawing units.
 */
export function partEraserTool(options: EraserToolOptions = {}): Tool {
  checkOptionalNumberOrFunction("eraserTool", "radius", options.radius, true);
  return defineTool(partEraserFunction(options));
}

function partEraserFunction(options: EraserToolOptions): ToolFunction {
  return (first, env) => {
    const { store, hit, setDraft } = env;
    const radius = resolvePositiveOption("eraserTool", "radius", options.radius, first.event, 8);
    const targets = new Map<Shape, Target>();
    let last: { x: number; y: number } | null = null;

    const erase = (p: { x: number; y: number }): void => {
      const from = last ?? p;
      const dist = Math.hypot(p.x - from.x, p.y - from.y);
      const stepSize = radius / 2;
      const steps =
        Number.isFinite(stepSize) && stepSize > 0 ? Math.max(1, Math.ceil(dist / stepSize)) : 1;
      const shapes = Object.values(store.getScene().shapes);
      let changed = false;
      for (let i = 1; i <= steps; i++) {
        const x = from.x + ((p.x - from.x) * i) / steps;
        const y = from.y + ((p.y - from.y) * i) / steps;
        for (const shape of shapes) {
          if (!touchableFor(env, shape)) continue;
          if (shape.type === "path" && (shape.text || shape.image)) {
            if (!targets.has(shape) && hit.test(shape, x, y, radius)) {
              targets.set(shape, {
                rounded: shape,
                left: [],
                patches: [{ op: "delete", id: shape.id }],
              });
              changed = true;
            }
            continue;
          }
          if (shape.style.strokeStyle === undefined) continue;
          const { style } = shape;
          let target = targets.get(shape);
          if (!target) {
            target = {
              rounded: {
                ...shape,
                style: { ...style, lineCap: "round", lineJoin: "round" },
              },
              patches: [],
            };
            targets.set(shape, target);
          }
          let linesLeft = target.left;
          let touched = false;
          if (linesLeft) {
            if (!linesLeft.length) continue;
          } else {
            // WebKit takes about a millisecond for `isPointInStroke` on a stroke of 300 points,
            // so a shape is hit-tested only until its first touch
            const shapeWithRoundEnds = target.rounded;
            if (!hit.test(shapeWithRoundEnds, x, y, radius)) continue;
            linesLeft = cuttableChains(shape);
            const erasedWhole = !linesLeft.length;
            touched = erasedWhole;
          }
          const at = shape.transform
            ? new DOMMatrix([...shape.transform]).inverse().transformPoint({ x, y })
            : { x, y };
          const radiusInTheShape = radius / scaleOf(shape.transform ?? IDENTITY);
          linesLeft = linesLeft.flatMap((line) => {
            const parts = cutWithCircle(
              line,
              at.x,
              at.y,
              radiusInTheShape + (style.lineWidth ?? 1) / 2,
            );
            if (!parts) return [line];
            touched = true;
            return parts;
          });
          target.left = linesLeft;
          if (touched) {
            target.patches = undefined;
            changed = true;
          }
        }
      }
      last = p;
      if (changed) {
        setDraft(
          [...targets].flatMap(([shape, target]) => {
            target.patches ??= patchesThatLeave(target.left ?? [], shape, shapes);
            return target.patches;
          }),
        );
      }
    };

    erase(first);
    return {
      move(samples) {
        for (const s of samples) erase(s);
      },
      end(sample) {
        erase(sample);
        const scene = store.getScene();
        const notChangedBySomeoneElse = (shape: Shape): boolean => scene.shapes[shape.id] === shape;
        const patches = [...targets].flatMap(([shape, target]) =>
          notChangedBySomeoneElse(shape) && touchableFor(env, shape) ? (target.patches ?? []) : [],
        );
        if (patches.length > 0) {
          const step = store.beginStep();
          store.apply(patches);
          step.commit();
        }
        setDraft([]);
      },
      cancel() {
        setDraft([]);
      },
    };
  };
}
