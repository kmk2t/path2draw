import { groupsOf, levelAround, levelsOf } from "../core/groups.ts";
import { applyToPoint, IDENTITY, multiply } from "../core/matrix.ts";
import { sortedShapes } from "../core/patch.ts";
import type { Matrix, Patch, Shape, ShapeId } from "../core/types.ts";
import type { MoveToolOptions } from "../publicInterface.ts";
import {
  cornersOf,
  DEFAULT_SELECTION_COLOR,
  frameContains,
  type Point,
  resizesWithTwoFingers,
  rotateHandleOf,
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
  type ToolEnvBetweenPresses,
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

const SHIFT_TURNS_BY = Math.PI / 12;
const ARROW = "d='M19 12a7 7 0 1 1-2-5l2 2V4'";
const ROTATE_CURSOR = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' fill='none' stroke-linecap='round'%3E%3Cpath ${ARROW} stroke='%23fff' stroke-width='5'/%3E%3Cpath ${ARROW} stroke='%23000' stroke-width='2'/%3E%3C/svg%3E") 12 12, grab`;

interface CornerHandles {
  centers: Point[];
  outside: boolean;
}

type Marquee = readonly [PointerSample, PointerSample];

/** What the tool shows only while it is pressed. */
interface Shown {
  marquee?: Marquee | undefined;
  /** The box around several shapes as it was at the press, turned with them */
  turned?: SelectionBox | undefined;
}

interface Handles {
  readonly resize: boolean;
  readonly rotate: boolean;
}

interface Grabbed {
  shapes: Shape[];
  box: SelectionBox;
  /** The index of the corner, or `null` for the handle that rotates */
  corner: number | null;
}

export const dragged = (first: PointerSample, sample: PointerSample, env: ToolEnv): boolean =>
  Math.hypot(sample.x - first.x, sample.y - first.y) >
  movesAfter(first, env.unitsPerPixel?.() ?? 1);

function cornerHandlesOf(box: SelectionBox, unitsPerCssPx: number): CornerHandles {
  const frame = cornersOf(box, box.gap);
  const shorterSideInCssPx =
    (Math.min(box.maxX - box.minX, box.maxY - box.minY) * box.scale) / unitsPerCssPx;
  const outside = shorterSideInCssPx < HANDLES_GO_OUTSIDE_A_SHAPE_SMALLER_THAN_CSS_PX;
  const [[x0, y0], , [x2, y2]] = frame as [Point, unknown, Point];
  const [cx, cy] = [(x0 + x2) / 2, (y0 + y2) / 2];
  const centers = frame.map(([x, y]): Point => {
    if (!outside) return [x, y];
    const length = Math.hypot(x - cx, y - cy) || 1;
    const away = (HANDLE_SIZE_CSS_PX * unitsPerCssPx) / length;
    return [x + (x - cx) * away, y + (y - cy) * away];
  });
  return { centers, outside };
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
  checkOptionalBoolean("moveTool", "rotate", options.rotate);
  const frame = options.frame ?? DEFAULT_SELECTION_COLOR;
  const resize = options.resize ?? true;
  const color = frame || DEFAULT_SELECTION_COLOR;
  const handles: Handles = { resize, rotate: !!frame && (options.rotate ?? true) };
  const shown: Shown = {};
  const parts: ToolParts = {
    adding: false,
    overlay(ctx, scene, env) {
      const unitsPerCssPx = env.unitsPerPixel?.() ?? 1;
      if (shown.marquee) {
        const [a, b] = shown.marquee;
        strokeThinRect(ctx, unitsPerCssPx, color, a.x, a.y, b.x - a.x, b.y - a.y);
      }
      const shapes = selectedShapesIn(scene, env);
      if (frame) strokeBoxAroundEachPart(ctx, scene, shapes, unitsPerCssPx, frame);
      const box = strokeFrameAroundSelection(ctx, scene, env, frame, shown.turned);
      if (!box) return;
      const size = HANDLE_SIZE_CSS_PX * unitsPerCssPx;
      ctx.save();
      ctx.setLineDash([]);
      ctx.strokeStyle = color;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      if (handles.rotate) {
        const { from, center } = rotateHandleOf(box, unitsPerCssPx);
        ctx.lineWidth = unitsPerCssPx;
        ctx.moveTo(...from);
        ctx.lineTo(...center);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(...center, size / 2, 0, Math.PI * 2);
        ctx.closePath();
      }
      ctx.lineWidth = HANDLE_LINE_WIDTH_CSS_PX * unitsPerCssPx;
      if (resize) {
        for (const [x, y] of cornerHandlesOf(box, unitsPerCssPx).centers) {
          ctx.rect(x - size / 2, y - size / 2, size, size);
        }
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    },
    cursor: (sample, env) =>
      grabbedBy(sample, env, handles)?.corner === null ? ROTATE_CURSOR : undefined,
  };
  const tool: ToolFunction & ToolParts = moveFunction(options, handles, shown, () => tool);
  return defineTool(tool, resize ? resizesWithTwoFingers(parts) : parts);
}

/** The handle of the selection in reach of the pointer. A corner goes before the one that rotates. */
function grabbedBy(
  sample: PointerSample,
  env: ToolEnvBetweenPresses,
  handles: Handles,
): Grabbed | null {
  const shapes = selectedShapesIn(env.store.getScene(), env);
  const unitsPerCssPx = env.unitsPerPixel?.() ?? 1;
  const box = selectionBoxOfShapes(shapes, unitsPerCssPx);
  if (!box) return null;
  const { centers, outside } = cornerHandlesOf(box, unitsPerCssPx);
  if (outside && frameContains(box, sample.x, sample.y)) return null;
  let nearest =
    (sample.pointerType === "touch" ? GRAB_RANGE_TOUCH_CSS_PX : GRAB_RANGE_CSS_PX) * unitsPerCssPx;
  let corner = -1;
  const isNearest = ([x, y]: Point): boolean => {
    const distance = Math.hypot(x - sample.x, y - sample.y);
    if (distance > nearest) return false;
    nearest = distance;
    return true;
  };
  if (handles.resize) {
    centers.forEach((center, i) => {
      if (isNearest(center)) corner = i;
    });
  }
  if (corner >= 0) return { shapes, box, corner };
  return handles.rotate && isNearest(rotateHandleOf(box, unitsPerCssPx).center)
    ? { shapes, box, corner: null }
    : null;
}

function handleDrag(
  first: PointerSample,
  env: ToolEnv,
  handles: Handles,
  shown: Shown,
): Drag | null {
  const grabbed = grabbedBy(first, env, handles);
  if (!grabbed) return null;
  const { shapes, box, corner } = grabbed;
  return corner === null
    ? rotateDrag(first, env, shapes, box, shown)
    : resizeDrag(first, env, shapes, box, corner);
}

function resizeDrag(
  first: PointerSample,
  env: ToolEnv,
  shapes: readonly Shape[],
  box: SelectionBox,
  corner: number,
): Drag | null {
  const corners = cornersOf(box, 0);
  const [gx, gy] = corners[corner] as Point;
  const [ax, ay] = corners[(corner + 2) % 4] as Point;
  const [dx, dy] = [gx - ax, gy - ay];
  const lengthSquared = dx * dx + dy * dy;
  if (!lengthSquared) return null;
  const [ox, oy] = [first.x - gx, first.y - gy];
  const smallest = smallestFactor(box, env.unitsPerPixel?.() ?? 1);
  return transformDrag(env, first, shapes, (matrix, p) => {
    const along = ((p.x - ox - ax) * dx + (p.y - oy - ay) * dy) / lengthSquared;
    const factor = Math.max(smallest, along);
    return factor === 1 ? null : scaledAround(matrix, factor, ax, ay);
  });
}

function rotateDrag(
  first: PointerSample,
  env: ToolEnv,
  shapes: readonly Shape[],
  box: SelectionBox,
  shown: Shown,
): Drag {
  const { matrix, minX, minY, maxX, maxY } = box;
  const [cx, cy] = applyToPoint(matrix, (minX + maxX) / 2, (minY + maxY) / 2);
  const angleOf = (x: number, y: number): number => Math.atan2(y - cy, x - cx);
  const handleAngle = angleOf(...rotateHandleOf(box, 1).center);
  const pressAngle = angleOf(first.x, first.y);
  const turned = (before: Matrix, p: PointerSample): Matrix | null => {
    let angle = angleOf(p.x, p.y) - pressAngle;
    if (p.event.shiftKey) {
      angle = Math.round((handleAngle + angle) / SHIFT_TURNS_BY) * SHIFT_TURNS_BY - handleAngle;
    }
    if (!angle) return null;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const turn: Matrix = [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy];
    return multiply(turn, before);
  };
  const drag = transformDrag(env, first, shapes, turned);
  let canceled = false;
  const stop = (): void => {
    shown.turned = undefined;
    globalThis.removeEventListener?.("keydown", onKeyDown, true);
  };
  const cancel = (): void => {
    stop();
    canceled = true;
    drag.cancel?.();
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    cancel();
  };
  return {
    move(samples) {
      if (canceled) return;
      globalThis.addEventListener?.("keydown", onKeyDown, true);
      if (shapes.length > 1) {
        shown.turned = { ...box, matrix: turned(matrix, samples.at(-1) ?? first) ?? matrix };
      }
      drag.move?.(samples);
    },
    end(sample) {
      stop();
      if (!canceled) drag.end?.(sample);
    },
    cancel,
  };
}

/**
 * A drag that shows the shapes with the transform `at` gives them for where the pointer is, and on
 * release writes them as one undo step.
 */
function transformDrag(
  env: ToolEnv,
  first: PointerSample,
  shapes: readonly Shape[],
  at: (matrix: Matrix, p: PointerSample) => Matrix | null,
  withoutDrag?: () => void,
): Drag {
  const along = thoseAlong(env.store.getScene(), shapes);
  const all = [...shapes, ...along];
  const patches = (p: PointerSample): Patch[] =>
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

function marqueeDrag(first: PointerSample, env: ToolEnv, shown: Shown, staysAdding: boolean): Drag {
  const adding = staysAdding || first.event.shiftKey;
  const before = adding ? idsOf(selectedShapesIn(env.store.getScene(), env)) : [];
  if (!adding) env.select?.([]);
  const to = (last?: PointerSample): void => {
    shown.marquee = last && [first, last];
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
  handles: Handles,
  shown: Shown,
  parts: () => ToolParts,
): ToolFunction {
  const press: ToolFunction = (first, env) => {
    const tool = parts();
    const stays = !!tool.adding;
    const adding = stays || first.event.shiftKey;
    const second = !adding && isSecondPress(tool.firstPress, first, env.unitsPerPixel?.() ?? 1);
    tool.firstPress = adding || second ? undefined : first;
    const byHandle = handleDrag(first, env, handles, shown);
    if (byHandle && !stays && !second) return byHandle;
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
    if (!picks) return byHandle ?? marqueeDrag(first, env, shown, stays);

    const others = selected.filter((shape) => !picks.includes(shape));
    const wasSelected = others.length + picks.length === selected.length;
    const select = (shapes: readonly Shape[]) => env.select?.(idsOf(shapes));
    const toggle = () => select(wasSelected ? others : [...others, ...picks]);
    const inPlace = stays ? toggle : further && (() => select(further));
    if (byHandle) {
      return inPlace
        ? {
            ...byHandle,
            end(sample) {
              if (dragged(first, sample, env)) return byHandle.end?.(sample);
              byHandle.cancel?.();
              inPlace();
            },
          }
        : byHandle;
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
