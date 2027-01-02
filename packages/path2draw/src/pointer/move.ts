import type { Scene, ShapeId } from "../core/types.ts";
import type { MoveToolOptions } from "../publicInterface.ts";
import {
  type Arranger,
  type Arranging,
  arrangerIn,
  cornerHandlesOf,
  framesIn,
  HANDLE_SIZE_CSS_PX,
  type Handles,
  idsOf,
  ROTATE,
} from "./arrange.ts";
import {
  DEFAULT_SELECTION_COLOR,
  resizesWithTwoFingers,
  rotateHandleOf,
  type SelectionBox,
  selectedShapesIn,
  strokeBox,
  strokeThinRect,
  writeAsStep,
} from "./frame.ts";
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

const HANDLE_LINE_WIDTH_CSS_PX = 1.5;
const GRAB_RANGE_CSS_PX = 12;
const GRAB_RANGE_TOUCH_CSS_PX = 22;
const FAINT = 0.4;

const ARROW = "d='M19 12a7 7 0 1 1-2-5l2 2V4'";
const ROTATE_CURSOR = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' fill='none' stroke-linecap='round'%3E%3Cpath ${ARROW} stroke='%23fff' stroke-width='5'/%3E%3Cpath ${ARROW} stroke='%23000' stroke-width='2'/%3E%3C/svg%3E") 12 12, grab`;

type Marquee = readonly [PointerSample, PointerSample];

interface Shown {
  marquee?: Marquee | undefined;
  turnedBox?: SelectionBox | undefined;
}

export const dragged = (first: PointerSample, sample: PointerSample, env: ToolEnv): boolean =>
  Math.hypot(sample.x - first.x, sample.y - first.y) >
  movesAfter(first, env.unitsPerPixel?.() ?? 1);

const unitsOf = (env: Pick<ToolEnv, "unitsPerPixel">): number => env.unitsPerPixel?.() ?? 1;

const arrangerOf = (env: ToolEnvBetweenPresses): Arranger => env.arranger?.() ?? arrangerIn(env);

const selectedIds = (env: ToolEnvBetweenPresses): ShapeId[] =>
  idsOf(selectedShapesIn(env.store.getScene(), env));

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
      if (!frame && !resize) return;
      const framesOf = (scene: Scene) =>
        framesIn(scene, selectedShapesIn(scene, env), unitsPerCssPx);
      const { all, around, parts } = env.frames?.(unitsPerCssPx) ?? framesOf(scene());
      const box = shown.turnedBox ?? all;
      if (!box) return;
      if (frame) {
        if (around) {
          ctx.save();
          ctx.globalAlpha = FAINT;
          strokeBox(ctx, unitsPerCssPx, frame, around, around.gap);
          ctx.restore();
        }
        for (const part of parts) strokeBox(ctx, unitsPerCssPx, frame, part, part.gap / 4, false);
        strokeBox(ctx, unitsPerCssPx, frame, box, box.gap);
      }
      const size = HANDLE_SIZE_CSS_PX * unitsPerCssPx;
      ctx.save();
      ctx.setLineDash([]);
      ctx.strokeStyle = color;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      if (handles.rotate) {
        const { stemStart, center } = rotateHandleOf(box, unitsPerCssPx);
        ctx.lineWidth = unitsPerCssPx;
        ctx.moveTo(...stemStart);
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
      grabbedBy(sample, env, handles) === ROTATE ? ROTATE_CURSOR : undefined,
  };
  const tool: ToolFunction & ToolParts = moveFunction(options, handles, shown, () => tool);
  return defineTool(tool, resize ? resizesWithTwoFingers(parts) : parts);
}

function grabbedBy(
  sample: PointerSample,
  env: ToolEnvBetweenPresses,
  handles: Handles,
): number | undefined {
  const units = unitsOf(env);
  const range = sample.pointerType === "touch" ? GRAB_RANGE_TOUCH_CSS_PX : GRAB_RANGE_CSS_PX;
  return arrangerOf(env).grabbed(sample, range * units, units, handles);
}

function handleDrag(
  first: PointerSample,
  env: ToolEnv,
  handles: Handles,
  shown: Shown,
): Drag | null {
  const handle = grabbedBy(first, env, handles);
  if (handle === undefined) return null;
  const arranging = arrangerOf(env).drag(selectedIds(env), first, unitsOf(env), handle);
  if (!arranging) return null;
  return handle === ROTATE
    ? rotateDrag(first, env, arranging, shown)
    : transformDrag(env, first, arranging);
}

function rotateDrag(first: PointerSample, env: ToolEnv, arranging: Arranging, shown: Shown): Drag {
  const drag = transformDrag(env, first, arranging);
  let canceled = false;
  const stop = (): void => {
    shown.turnedBox = undefined;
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
      drag.move?.(samples);
      shown.turnedBox = arranging.turned;
    },
    end(sample) {
      stop();
      if (!canceled) drag.end?.(sample);
    },
    cancel,
  };
}

/** Shows the shapes as they are dragged, and on release writes them as one undo step */
function transformDrag(
  env: ToolEnv,
  first: PointerSample,
  arranging: Arranging,
  withoutDrag?: () => void,
): Drag {
  const cancel = (): void => {
    arranging.cancel();
    env.setDraft([]);
  };
  return {
    move(samples) {
      const { x, y, event } = samples.at(-1) ?? first;
      env.setDraft(arranging.to(x, y, event.shiftKey), arranging.along);
    },
    end(sample) {
      const { x, y, event } = sample;
      const isClick = withoutDrag && !dragged(first, sample, env);
      const isMoved = !isClick && (x !== first.x || y !== first.y);
      const patches = isMoved ? arranging.end(x, y, event.shiftKey) : [];
      cancel();
      if (isClick) withoutDrag();
      else writeAsStep(env.store, patches);
    },
    cancel,
  };
}

function marqueeDrag(first: PointerSample, env: ToolEnv, shown: Shown, staysAdding: boolean): Drag {
  const adding = staysAdding || first.event.shiftKey;
  const before = adding ? selectedIds(env) : [];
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
          ? [...before, ...arrangerOf(env).touchedBy(first, sample)]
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
    const second = !adding && isSecondPress(tool.firstPress, first, unitsOf(env));
    tool.firstPress = adding || second ? undefined : first;
    const byHandle = handleDrag(first, env, handles, shown);
    if (byHandle && !stays && !second) return byHandle;
    const tolerance =
      typeof options.tolerance === "function"
        ? options.tolerance(first.event)
        : (options.tolerance ?? 4);
    const arranger = arrangerOf(env);
    const { whole, further } = arranger.pressed(first, tolerance, second);
    const picks = whole ?? further;
    if (!picks) return byHandle ?? marqueeDrag(first, env, shown, stays);

    const selected = selectedIds(env);
    const picked = new Set(picks);
    const others = selected.filter((id) => !picked.has(id));
    const wasSelected = others.length + picks.length === selected.length;
    const select = (ids: readonly ShapeId[]) => env.select?.(ids);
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
    const arranging = arranger.drag(moving, first, unitsOf(env));
    if (!arranging) return null;
    const drag = transformDrag(env, first, arranging, withoutDrag);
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
