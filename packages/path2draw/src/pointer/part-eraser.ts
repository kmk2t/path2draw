import { newShapeId, type Patch, type Shape, type Style, zBetween } from "../core/index.ts";
import { IDENTITY, scaleOf } from "../core/matrix.ts";
import { core } from "../core/wasm/core.ts";
import type { EraserToolOptions } from "./eraser.ts";
import { touchableFor } from "./hit.ts";
import {
  checkOptionalNumberOrFunction,
  defineTool,
  resolvePositiveOption,
  type Tool,
  type ToolFunction,
} from "./tool.ts";

interface Chains {
  flat: Float64Array;
  box: readonly number[];
}

interface Target {
  rounded: Shape;
  left?: Chains;
  patches?: Patch[];
}

const NOTHING: Chains = { flat: new Float64Array(), box: [] };

function givenChains(): Chains {
  const { numbers, box } = core();
  return { flat: numbers(), box: box() ?? [] };
}

function cuttableChains(shape: Shape): Chains {
  const { run, putNumbers, putText } = core();
  if (shape.type === "stroke") run.stroke_chains(...putNumbers(shape.points));
  else run.path_chains(...putText(shape.d));
  return givenChains();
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

function geometriesOf({ flat }: Chains, isStroke: boolean): object[] {
  const { run, putNumbers, numbers, text } = core();
  if (!isStroke) {
    run.chains_data(...putNumbers(flat));
    return text()
      .split("\n")
      .slice(0, -1)
      .map((d) => ({ d }));
  }
  run.chains_points(...putNumbers(flat));
  const lines = numbers();
  const geometries: object[] = [];
  for (let i = 0; i < lines.length; ) {
    const from = i + 1;
    i = from + (lines[i] as number);
    geometries.push({ points: [...lines.subarray(from, i)] });
  }
  return geometries;
}

function cutWithCircle({ flat, box }: Chains, cx: number, cy: number, r: number): Chains | null {
  const [x0, y0, x1, y1] = box as [number, number, number, number];
  if (!(cx + r >= x0 && cx - r <= x1 && cy + r >= y0 && cy - r <= y1)) return null;
  const { run, putNumbers } = core();
  return run.cut(...putNumbers(flat), cx, cy, r) ? givenChains() : null;
}

function fillCoversNothing(shape: Shape): boolean {
  const { flat } = cuttableChains(shape);
  const { run, putNumbers } = core();
  return !!run.chains_flat(...putNumbers(flat));
}

function patchesThatLeave(chains: Chains, shape: Shape, shapes: readonly Shape[]): Patch[] {
  const geometries = geometriesOf(chains, shape.type === "stroke");
  const [first, ...others] = geometries;
  const { pressures, ...shapeWithoutPressures } = shape as Shape & { pressures?: number[] };
  let z = shape.z;
  let nextZAbove: string | null = null;
  for (const s of shapes)
    if (s.z > z && (nextZAbove === null || s.z < nextZAbove)) nextZAbove = s.z;
  const put = (geometry: object, style = shape.style): Patch => {
    z = zBetween(z, nextZAbove);
    return {
      op: "put",
      shape: { ...shapeWithoutPressures, ...geometry, style, id: newShapeId(), z } as Shape,
    };
  };
  if (shape.style.fillStyle !== undefined && !fillCoversNothing(shape)) {
    const outline = outlineOnly(shape.style);
    return [
      { op: "update", id: shape.id, props: { style: fillOnly(shape.style) } },
      ...geometries.map((geometry) => put(geometry, outline)),
    ];
  }
  if (!first) return [{ op: "delete", id: shape.id }];
  return [
    {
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
                left: NOTHING,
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
            if (!linesLeft.flat.length) continue;
          } else {
            // WebKit takes about a millisecond for `isPointInStroke` on a stroke of 300 points,
            // so a shape is hit-tested only until its first touch
            const shapeWithRoundEnds = target.rounded;
            if (!hit.test(shapeWithRoundEnds, x, y, radius)) continue;
            linesLeft = cuttableChains(shape);
            const erasedWhole = !linesLeft.flat.length;
            touched = erasedWhole;
          }
          const at = shape.transform
            ? new DOMMatrix([...shape.transform]).inverse().transformPoint({ x, y })
            : { x, y };
          const radiusInTheShape = radius / scaleOf(shape.transform ?? IDENTITY);
          const cut = cutWithCircle(
            linesLeft,
            at.x,
            at.y,
            radiusInTheShape + (style.lineWidth ?? 1) / 2,
          );
          if (cut) {
            linesLeft = cut;
            touched = true;
          }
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
            target.patches ??= patchesThatLeave(target.left ?? NOTHING, shape, shapes);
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
