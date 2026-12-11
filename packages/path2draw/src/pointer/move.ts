import { IDENTITY } from "../core/matrix.ts";
import type { Matrix, Patch, Shape } from "../core/types.ts";
import type { MoveToolOptions } from "../publicInterface.ts";
import {
  cornersOf,
  DEFAULT_SELECTION_COLOR,
  frameContains,
  resizesWithTwoFingers,
  type SelectionBox,
  scaledAround,
  selectedIn,
  selectionBoxOf,
  smallestFactor,
  strokeFrameAroundSelectedShape,
} from "./frame.ts";
import {
  checkOptionalBoolean,
  checkOptionalColor,
  checkOptionalFunction,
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

function cornerHandlesOf(shape: Shape, unitsPerCssPx: number): CornerHandles | null {
  const box = selectionBoxOf(shape, unitsPerCssPx);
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

export function moveTool(options: MoveToolOptions = {}): Tool {
  checkOptionalNumberOrFunction("moveTool", "tolerance", options.tolerance, false);
  checkOptionalFunction("moveTool", "onSelect", options.onSelect);
  if (options.frame !== false) checkOptionalColor("moveTool", "frame", options.frame);
  checkOptionalBoolean("moveTool", "resize", options.resize);
  const frame = options.frame ?? DEFAULT_SELECTION_COLOR;
  const resize = options.resize ?? true;
  const handleColor = frame || DEFAULT_SELECTION_COLOR;
  const parts: ToolParts = {
    overlay(ctx, scene, env) {
      const shape = frame
        ? strokeFrameAroundSelectedShape(ctx, scene, env, frame)
        : selectedIn(scene, env);
      const unitsPerCssPx = env.unitsPerPixel?.() ?? 1;
      const handles = resize && shape && cornerHandlesOf(shape, unitsPerCssPx);
      if (!handles) return;
      const size = HANDLE_SIZE_CSS_PX * unitsPerCssPx;
      ctx.save();
      ctx.setLineDash([]);
      ctx.strokeStyle = handleColor;
      ctx.fillStyle = "#fff";
      ctx.lineWidth = HANDLE_LINE_WIDTH_CSS_PX * unitsPerCssPx;
      ctx.beginPath();
      for (const [x, y] of handles.centers) ctx.rect(x - size / 2, y - size / 2, size, size);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    },
  };
  return defineTool(
    moveFunction(options, resize),
    resize ? resizesWithTwoFingers(parts) : frame ? parts : undefined,
  );
}

function resizeDrag(first: PointerSample, env: ToolEnv): Drag | null {
  const { store, setDraft } = env;
  const shape = selectedIn(store.getScene(), env);
  const unitsPerCssPx = env.unitsPerPixel?.() ?? 1;
  const handles = shape && cornerHandlesOf(shape, unitsPerCssPx);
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
  const { id } = shape;
  const resized = (p: { x: number; y: number }): Patch | null => {
    const along = ((p.x - ox - ax) * dx + (p.y - oy - ay) * dy) / lengthSquared;
    const factor = Math.max(smallest, along);
    if (factor === 1) return null;
    return { op: "update", id, props: { transform: scaledAround(box.matrix, factor, ax, ay) } };
  };
  return {
    move(samples) {
      const patch = resized(samples.at(-1) ?? first);
      setDraft(patch ? [patch] : []);
    },
    end(sample) {
      setDraft([]);
      const patch = resized(sample);
      if (!patch || !store.getScene().shapes[id]) return;
      const step = store.beginStep();
      store.apply(patch);
      step.commit();
    },
    cancel() {
      setDraft([]);
    },
  };
}

function moveFunction(options: MoveToolOptions, resize: boolean): ToolFunction {
  return (first, env) => {
    const resizing = resize ? resizeDrag(first, env) : null;
    if (resizing) return resizing;
    const { store, hit, setDraft, select, handleOf } = env;
    const tolerance =
      typeof options.tolerance === "function"
        ? options.tolerance(first.event)
        : (options.tolerance ?? 4);
    const picked = hit.pick(store.getScene(), first.x, first.y, tolerance);
    if (!picked) {
      select?.(null);
      if (handleOf) options.onSelect?.(null);
      return null;
    }
    const id = picked.id;
    const base: Matrix = picked.transform ?? IDENTITY;
    select?.(id);
    const handle = handleOf?.(id);
    if (handle) options.onSelect?.(handle);

    const moved = (p: { x: number; y: number }): Patch => {
      const [a, b, c, d, e, f] = base;
      const transform: Matrix = [a, b, c, d, e + p.x - first.x, f + p.y - first.y];
      return { op: "update", id, props: { transform } };
    };

    return {
      move(samples) {
        const last = samples.at(-1);
        if (last) setDraft([moved(last)]);
      },
      end(sample) {
        setDraft([]);
        // Pressed and released in place, or someone else deleted the shape: write nothing
        if (sample.x === first.x && sample.y === first.y) return;
        if (!store.getScene().shapes[id]) return;
        const step = store.beginStep();
        store.apply(moved(sample));
        step.commit();
      },
      cancel() {
        setDraft([]);
      },
    };
  };
}
