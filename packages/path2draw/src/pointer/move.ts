import { groupsOf, levelAround, levelsOf } from "../core/groups.ts";
import { IDENTITY } from "../core/matrix.ts";
import { sortedShapes } from "../core/patch.ts";
import type { Matrix, Patch, Shape, ShapeId } from "../core/types.ts";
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
  strokeBoxAroundEachPart,
  strokeFrameAroundSelection,
  strokeThinRect,
  thoseAlong,
  writeExisting,
} from "./frame.ts";
import { touchableFor } from "./hit.ts";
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
import { type Drag, isSecondPress, movesAfter, type PointerSample } from "./track.ts";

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

type Marquee = readonly [PointerSample, PointerSample];

export const dragged = (first: PointerSample, sample: PointerSample, env: ToolEnv): boolean =>
  Math.hypot(sample.x - first.x, sample.y - first.y) >
  movesAfter(first, env.unitsPerPixel?.() ?? 1);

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

const idsOf = (shapes: readonly Shape[]): ShapeId[] => shapes.map((shape) => shape.id);

/** Whether a press can select the shapes together: nobody else holds one of them. */
const free = (env: ToolEnv, shapes: readonly Shape[]): boolean =>
  shapes.every((shape) => touchableFor(env, shape));

/**
 * The shapes that can be selected whose bounding box (as `selection.bounds` has it) touches the
 * box, each with its whole outermost group.
 */
function touchedBy(env: ToolEnv, [a, b]: Marquee): ShapeId[] {
  const shapes = sortedShapes(env.store.getScene());
  const groups = groupsOf(shapes);
  const seen = new Set<string>();
  return shapes.flatMap((shape) => {
    const outermost = shape.groups?.[0];
    if (outermost && seen.has(outermost)) return [];
    const box = touchableFor(env, shape) && shapeGeometry(shape)?.bounds;
    const isTouched =
      box &&
      box.x <= Math.max(a.x, b.x) &&
      box.x + box.width >= Math.min(a.x, b.x) &&
      box.y <= Math.max(a.y, b.y) &&
      box.y + box.height >= Math.min(a.y, b.y);
    if (!isTouched) return [];
    if (outermost) seen.add(outermost);
    const [whole = []] = levelsOf(groups, shape);
    return free(env, whole) ? idsOf(whole) : [];
  });
}

export function moveTool(options: MoveToolOptions = {}): Tool {
  checkOptionalNumberOrFunction("moveTool", "tolerance", options.tolerance, false);
  if (options.frame !== false) checkOptionalColor("moveTool", "frame", options.frame);
  checkOptionalBoolean("moveTool", "resize", options.resize);
  const frame = options.frame ?? DEFAULT_SELECTION_COLOR;
  const resize = options.resize ?? true;
  const color = frame || DEFAULT_SELECTION_COLOR;
  let marquee: Marquee | undefined;
  const parts: ToolParts = {
    adding: false,
    overlay(ctx, scene, env) {
      const unitsPerCssPx = env.unitsPerPixel?.() ?? 1;
      if (marquee) {
        const [a, b] = marquee;
        strokeThinRect(ctx, unitsPerCssPx, color, a.x, a.y, b.x - a.x, b.y - a.y);
      }
      const shapes = selectedShapesIn(scene, env);
      if (frame) strokeBoxAroundEachPart(ctx, scene, shapes, unitsPerCssPx, frame);
      const box = strokeFrameAroundSelection(ctx, scene, env, frame);
      const handles = resize && cornerHandlesOf(box, unitsPerCssPx);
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
  const tool: ToolFunction & ToolParts = moveFunction(
    options,
    resize,
    (box) => {
      marquee = box;
    },
    () => tool,
  );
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
 * release writes them as one undo step.
 */
function transformDrag(
  env: ToolEnv,
  first: PointerSample,
  shapes: readonly Shape[],
  at: (matrix: Matrix, p: { x: number; y: number }) => Matrix | null,
  withoutDrag?: () => void,
): Drag {
  const along = thoseAlong(env.store.getScene(), shapes);
  const all = [...shapes, ...along];
  const patches = (p: { x: number; y: number }): Patch[] =>
    all.flatMap(({ id, transform }) => {
      const next = at(transform ?? IDENTITY, p);
      return next ? [{ op: "update", id, props: { transform: next } }] : [];
    });
  return {
    move(samples) {
      env.setDraft(patches(samples.at(-1) ?? first), idsOf(along));
    },
    end(sample) {
      env.setDraft([]);
      if (withoutDrag && !dragged(first, sample, env)) withoutDrag();
      else if (sample.x !== first.x || sample.y !== first.y) {
        writeExisting(env, all, patches(sample));
      }
    },
    cancel() {
      env.setDraft([]);
    },
  };
}

function marqueeDrag(
  first: PointerSample,
  env: ToolEnv,
  show: (marquee?: Marquee) => void,
  staysAdding: boolean,
): Drag {
  const adding = staysAdding || first.event.shiftKey;
  const before = adding ? idsOf(selectedShapesIn(env.store.getScene(), env)) : [];
  if (!adding) env.select?.([]);
  const to = (last?: PointerSample): void => {
    show(last && [first, last]);
    env.redraw?.();
  };
  return {
    move(samples) {
      to(samples.at(-1));
    },
    end(sample) {
      to();
      env.select?.(
        dragged(first, sample, env)
          ? [...before, ...touchedBy(env, [first, sample])]
          : staysAdding
            ? before
            : [],
      );
    },
    cancel() {
      to();
    },
  };
}

function moveFunction(
  options: MoveToolOptions,
  resize: boolean,
  show: (marquee?: Marquee) => void,
  parts: () => ToolParts,
): ToolFunction {
  const press: ToolFunction = (first, env) => {
    const tool = parts();
    const stays = !!tool.adding;
    const adding = stays || first.event.shiftKey;
    const second = !adding && isSecondPress(tool.firstPress, first, env.unitsPerPixel?.() ?? 1);
    tool.firstPress = adding || second ? undefined : first;
    const resizing = resize ? resizeDrag(first, env) : null;
    if (resizing && !stays && !second) return resizing;
    const { store, hit } = env;
    const tolerance =
      typeof options.tolerance === "function"
        ? options.tolerance(first.event)
        : (options.tolerance ?? 4);
    const scene = store.getScene();
    const picked = hit.pick(scene, first.x, first.y, tolerance);
    const selected = selectedShapesIn(scene, env);
    const levels = picked ? levelsOf(groupsOf(sortedShapes(scene)), picked) : [];
    const pressed = levels.slice(levelAround(levels, selected) + 1);
    const whole = pressed[0] && free(env, pressed[0]) ? pressed[0] : undefined;
    const further = second
      ? pressed.slice(whole ? 1 : 0).find((level) => free(env, level))
      : undefined;
    const picks = whole ?? further;
    if (!picks) return resizing ?? marqueeDrag(first, env, show, stays);

    const others = selected.filter((shape) => !picks.includes(shape));
    const wasSelected = others.length + picks.length === selected.length;
    const select = (shapes: readonly Shape[]) => env.select?.(idsOf(shapes));
    const toggle = () => select(wasSelected ? others : [...others, ...picks]);
    const inPlace = stays ? toggle : further && (() => select(further));
    if (resizing) {
      return inPlace
        ? {
            ...resizing,
            end(sample) {
              if (dragged(first, sample, env)) return resizing.end?.(sample);
              resizing.cancel?.();
              inPlace();
            },
          }
        : resizing;
    }
    if (adding && wasSelected && !stays) {
      toggle();
      return null;
    }
    const withoutDrag = wasSelected
      ? (inPlace ?? (others.length > 0 ? () => select(picks) : undefined))
      : undefined;
    const moving = withoutDrag ? selected : adding ? [...others, ...picks] : picks;
    if (!withoutDrag) select(moving);
    const drag = transformDrag(
      env,
      first,
      moving,
      ([a, b, c, d, e, f], p) => [a, b, c, d, e + p.x - first.x, f + p.y - first.y],
      withoutDrag,
    );
    return stays
      ? {
          ...drag,
          cancel() {
            drag.cancel?.();
            select(selected);
          },
        }
      : drag;
  };
  return (first, env) => {
    const drag = press(first, env);
    const noFirstPress = (): void => {
      parts().firstPress = undefined;
    };
    return (
      drag && {
        ...drag,
        end(sample) {
          if (dragged(first, sample, env)) noFirstPress();
          drag.end?.(sample);
        },
        cancel() {
          noFirstPress();
          drag.cancel?.();
        },
      }
    );
  };
}
