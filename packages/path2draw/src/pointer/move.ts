import { IDENTITY } from "../core/matrix.ts";
import { sortedShapes } from "../core/patch.ts";
import type { Matrix, Patch, Scene, Shape, ShapeId } from "../core/types.ts";
import type { MoveToolOptions } from "../publicInterface.ts";
import {
  cornersOf,
  DEFAULT_SELECTION_COLOR,
  frameContains,
  resizesWithTwoFingers,
  type SelectionBox,
  scaledAround,
  selectedShapesIn,
  selectionBoxOfShapes,
  smallestFactor,
  strokeDashedRect,
  strokeFrameAroundSelection,
  writeExisting,
} from "./frame.ts";
import { touchable } from "./hit.ts";
import { shapeGeometry } from "./shape-d.ts";
import {
  checkOptionalBoolean,
  checkOptionalColor,
  checkOptionalNumberOrFunction,
  defineTool,
  type Tool,
  type ToolEnv,
  type ToolFunction,
  type ToolParts,
} from "./tool.ts";
import type { Drag, PointerSample } from "./track.ts";

export type { MoveToolOptions };

const HANDLE_SIZE_CSS_PX = 8;
const HANDLE_LINE_WIDTH_CSS_PX = 1.5;
const GRAB_RANGE_CSS_PX = 12;
const GRAB_RANGE_TOUCH_CSS_PX = 22;
const HANDLES_GO_OUTSIDE_A_SHAPE_SMALLER_THAN_CSS_PX = 24;

interface CornerHandles {
  box: SelectionBox;
  centers: [number, number][];
  outside: boolean;
}

/** A box between two corners: the drag that selects the shapes it touches. */
interface Marquee {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function cornerHandlesOf(box: SelectionBox | null, unitsPerCssPx: number): CornerHandles | null {
  if (!box) return null;
  const frame = cornersOf(box, box.gap);
  const shorterSideInCssPx =
    (Math.min(box.maxX - box.minX, box.maxY - box.minY) * box.scale) / unitsPerCssPx;
  const outside = shorterSideInCssPx < HANDLES_GO_OUTSIDE_A_SHAPE_SMALLER_THAN_CSS_PX;
  const [[x0, y0], , [x2, y2]] = frame as [[number, number], unknown, [number, number]];
  const [cx, cy] = [(x0 + x2) / 2, (y0 + y2) / 2];
  const centers = frame.map(([x, y]): [number, number] => {
    if (!outside) return [x, y];
    const length = Math.hypot(x - cx, y - cy) || 1;
    const away = (HANDLE_SIZE_CSS_PX * unitsPerCssPx) / length;
    return [x + (x - cx) * away, y + (y - cy) * away];
  });
  return { box, centers, outside };
}

/** The shapes that can be selected whose bounding box (as `selection.bounds` has it) touches the box, bottom to top. */
function touchedBy(scene: Scene, { x0, y0, x1, y1 }: Marquee): ShapeId[] {
  return sortedShapes(scene).flatMap((shape) => {
    const box = touchable(shape) && shapeGeometry(shape)?.bounds;
    return box &&
      box.x <= Math.max(x0, x1) &&
      box.x + box.width >= Math.min(x0, x1) &&
      box.y <= Math.max(y0, y1) &&
      box.y + box.height >= Math.min(y0, y1)
      ? [shape.id]
      : [];
  });
}

export function moveTool(options: MoveToolOptions = {}): Tool {
  checkOptionalNumberOrFunction("moveTool", "tolerance", options.tolerance, false);
  if (options.frame !== false) checkOptionalColor("moveTool", "frame", options.frame);
  checkOptionalBoolean("moveTool", "resize", options.resize);
  const frame = options.frame ?? DEFAULT_SELECTION_COLOR;
  const resize = options.resize ?? true;
  const color = frame || DEFAULT_SELECTION_COLOR;
  const state: { marquee: Marquee | null } = { marquee: null };
  const parts: ToolParts = {
    overlay(ctx, scene, env) {
      const unitsPerCssPx = env.unitsPerPixel?.() ?? 1;
      const { marquee } = state;
      if (marquee) {
        const { x0, y0, x1, y1 } = marquee;
        strokeDashedRect(ctx, unitsPerCssPx, color, x0, y0, x1 - x0, y1 - y0);
      }
      const framed = strokeFrameAroundSelection(ctx, scene, env, frame);
      const handles = resize && framed && cornerHandlesOf(framed.box, unitsPerCssPx);
      if (!handles) return;
      const size = HANDLE_SIZE_CSS_PX * unitsPerCssPx;
      ctx.save();
      ctx.setLineDash([]);
      ctx.strokeStyle = color;
      ctx.fillStyle = "#fff";
      ctx.lineWidth = HANDLE_LINE_WIDTH_CSS_PX * unitsPerCssPx;
      ctx.beginPath();
      for (const [x, y] of handles.centers) ctx.rect(x - size / 2, y - size / 2, size, size);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    },
  };
  const tool = moveFunction(options, resize, state);
  return defineTool(tool, resize ? resizesWithTwoFingers(parts) : parts);
}

function resizeDrag(first: PointerSample, env: ToolEnv): Drag | null {
  const { store } = env;
  const shapes = selectedShapesIn(store.getScene(), env);
  const unitsPerCssPx = env.unitsPerPixel?.() ?? 1;
  const handles = cornerHandlesOf(selectionBoxOfShapes(shapes, unitsPerCssPx), unitsPerCssPx);
  if (!handles) return null;
  const { box, centers, outside } = handles;
  if (outside && frameContains(box, first.x, first.y)) return null;
  let nearest =
    (first.pointerType === "touch" ? GRAB_RANGE_TOUCH_CSS_PX : GRAB_RANGE_CSS_PX) * unitsPerCssPx;
  let grabbed = -1;
  centers.forEach(([x, y], i) => {
    const distance = Math.hypot(x - first.x, y - first.y);
    if (distance <= nearest) {
      nearest = distance;
      grabbed = i;
    }
  });
  if (grabbed < 0) return null;
  const corners = cornersOf(box, 0);
  const [gx, gy] = corners[grabbed] as [number, number];
  const [ax, ay] = corners[(grabbed + 2) % 4] as [number, number];
  const [dx, dy] = [gx - ax, gy - ay];
  const lengthSquared = dx * dx + dy * dy;
  if (!lengthSquared) return null;
  const [ox, oy] = [first.x - gx, first.y - gy];
  const smallest = smallestFactor(box, unitsPerCssPx);
  return transformDrag(env, first, shapes, (matrix, p) => {
    const along = ((p.x - ox - ax) * dx + (p.y - oy - ay) * dy) / lengthSquared;
    const factor = Math.max(smallest, along);
    return factor === 1 ? null : scaledAround(matrix, factor, ax, ay);
  });
}

/**
 * A drag that shows the shapes with the transform `at` gives them for where the pointer is, and on
 * release writes them as one undo step. A release where the press was calls `still` instead.
 */
function transformDrag(
  env: ToolEnv,
  first: PointerSample,
  shapes: readonly Shape[],
  at: (matrix: Matrix, p: { x: number; y: number }) => Matrix | null,
  still?: () => void,
): Drag {
  const patches = (p: { x: number; y: number }): Patch[] =>
    shapes.flatMap(({ id, transform }) => {
      const next = at(transform ?? IDENTITY, p);
      return next ? [{ op: "update", id, props: { transform: next } }] : [];
    });
  return {
    move(samples) {
      env.setDraft(patches(samples.at(-1) ?? first));
    },
    end(sample) {
      env.setDraft([]);
      if (sample.x === first.x && sample.y === first.y) still?.();
      else writeExisting(env.store, patches(sample));
    },
    cancel() {
      env.setDraft([]);
    },
  };
}

function marqueeDrag(first: PointerSample, env: ToolEnv, state: { marquee: Marquee | null }): Drag {
  const adding = first.event.shiftKey;
  const before = adding ? selectedShapesIn(env.store.getScene(), env).map((s) => s.id) : [];
  if (!adding) env.select?.([]);
  const stop = (): void => {
    state.marquee = null;
    env.redraw?.();
  };
  return {
    move(samples) {
      const last = samples.at(-1);
      if (!last) return;
      state.marquee = { x0: first.x, y0: first.y, x1: last.x, y1: last.y };
      env.redraw?.();
    },
    end(sample) {
      stop();
      const dragged = sample.x !== first.x || sample.y !== first.y;
      const marquee = { x0: first.x, y0: first.y, x1: sample.x, y1: sample.y };
      env.select?.(dragged ? [...before, ...touchedBy(env.store.getScene(), marquee)] : []);
    },
    cancel: stop,
  };
}

function moveFunction(
  options: MoveToolOptions,
  resize: boolean,
  state: { marquee: Marquee | null },
): ToolFunction {
  return (first, env) => {
    const resizing = resize ? resizeDrag(first, env) : null;
    if (resizing) return resizing;
    const { store, hit } = env;
    const tolerance =
      typeof options.tolerance === "function"
        ? options.tolerance(first.event)
        : (options.tolerance ?? 4);
    const scene = store.getScene();
    const picked = hit.pick(scene, first.x, first.y, tolerance);
    if (!picked) return marqueeDrag(first, env, state);

    const selected = selectedShapesIn(scene, env);
    const others = selected.filter((shape) => shape.id !== picked.id);
    const wasSelected = others.length < selected.length;
    const shift = first.event.shiftKey;
    const aloneOnRelease = !shift && wasSelected && selected.length > 1;
    if (shift && wasSelected) {
      env.select?.(others.map((shape) => shape.id));
      return null;
    }
    const moving = aloneOnRelease ? selected : shift ? [...selected, picked] : [picked];
    if (!aloneOnRelease) env.select?.(moving.map((shape) => shape.id));
    return transformDrag(
      env,
      first,
      moving,
      ([a, b, c, d, e, f], p) => [a, b, c, d, e + p.x - first.x, f + p.y - first.y],
      () => aloneOnRelease && env.select?.([picked.id]),
    );
  };
}
