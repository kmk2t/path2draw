import type { Shape, ShapeId } from "../core/types.ts";
import { editTool, handlesOf } from "./edit.ts";
import { RESIZES_WITH_TWO_FINGERS, selectedIn } from "./frame.ts";
import { dragged, moveTool } from "./move.ts";
import { openWordsOf, type TextField } from "./text-field.ts";
import {
  defineTool,
  type Tool,
  type ToolEnv,
  type ToolEnvBetweenPresses,
  type ToolFunction,
  type ToolParts,
  toolFunction,
} from "./tool.ts";
import { type Drag, isSecondPress, type PointerSample } from "./track.ts";

export interface PointEditing {
  readonly on: boolean;
  /** What `enter` shows for the shape that is selected now. */
  readonly shows: "points" | "words" | undefined;
  enter(words?: boolean): boolean;
  leave(): boolean;
  settle(): void;
  connect(env: () => ToolEnvBetweenPresses | undefined, changed: () => void): void;
}

const editingOf = new WeakMap<Tool, PointEditing>();

export const addingPartOf = (tool: Tool): Pick<ToolParts, "adding"> => toolFunction(tool);

export const pointEditingOf = (tool: Tool): PointEditing | undefined => editingOf.get(tool);

const unitsOf = (env: ToolEnvBetweenPresses): number => env.unitsPerPixel?.() ?? 1;

const selectedAlone = (env: ToolEnvBetweenPresses): Shape | undefined =>
  selectedIn(env.store.getScene(), env);

export function selectTool(options: {
  tolerance(event: PointerEvent): number;
  textLabel: string;
}): Tool {
  const { tolerance, textLabel } = options;
  const whole = toolFunction(moveTool({ tolerance }));
  const wholeWithoutCorners = toolFunction(moveTool({ tolerance, frame: false, resize: false }));
  let points: ToolFunction & ToolParts = whole;
  let editing: ShapeId | undefined;
  let field: TextField | null = null;
  let firstPress: PointerSample | undefined;
  let envNow = (): ToolEnvBetweenPresses | undefined => undefined;
  let changed = (): void => {};

  const edit = (id?: ShapeId): void => {
    if (editing === id) return;
    editing = id;
    if (id) whole.adding = false;
    envNow()?.redraw?.();
    changed();
  };

  const pickedAt = (press: PointerSample, env: ToolEnv): Shape | null | undefined =>
    env.hit.pick(env.store.getScene(), press.x, press.y, tolerance(press.event));

  const goInto = (shape: Shape, env: ToolEnvBetweenPresses, words = true): boolean => {
    if (words) {
      field = openWordsOf(env, shape, textLabel, () => {
        field = null;
      });
      if (field) return true;
    }
    if (!handlesOf(shape, unitsOf(env))) return false;
    points = toolFunction(editTool(options, pressBesideTheShape));
    edit(shape.id);
    return true;
  };

  const startingLate = (
    first: PointerSample,
    env: ToolEnv,
    begin: () => Drag | null,
    inPlace: () => void,
    undo?: () => void,
  ): Drag => {
    let drag: Drag | null | undefined;
    const begun = (sample: PointerSample): boolean => {
      if (drag === undefined && dragged(first, sample, env)) {
        firstPress = undefined;
        drag = begin();
      }
      return drag !== undefined;
    };
    return {
      move(samples) {
        if (begun(samples.at(-1) ?? first)) drag?.move?.(samples);
      },
      end(last) {
        if (begun(last)) drag?.end?.(last);
        else inPlace();
      },
      cancel() {
        firstPress = undefined;
        drag?.cancel?.();
        undo?.();
      },
    };
  };

  const pressTheWhole = (
    first: PointerSample,
    env: ToolEnv,
    press = whole,
    undo?: () => void,
  ): Drag | null => {
    const drag = press(first, env);
    firstPress = press.firstPress;
    return (
      drag &&
      startingLate(
        first,
        env,
        () => drag,
        () => drag.end?.(first),
        () => {
          drag.cancel?.();
          undo?.();
        },
      )
    );
  };

  const pressBesideTheShape: ToolFunction = (first, env) => {
    const id = editing;
    const backToThePoints = (): void => {
      if (!id || editing === id) return;
      env.select?.([id]);
      if (selectedAlone(env)) edit(id);
    };
    const leave = (): void => edit();
    if (pickedAt(first, env)) {
      leave();
      return pressTheWhole(first, env, wholeWithoutCorners, backToThePoints);
    }
    return startingLate(
      first,
      env,
      () => {
        leave();
        return wholeWithoutCorners(first, env);
      },
      leave,
      backToThePoints,
    );
  };

  const tool = defineTool(
    (press, env) => {
      const before = firstPress;
      firstPress = undefined;
      whole.firstPress = before;
      if (field) {
        field.end();
        return null;
      }
      if (editing) return points(press, env);
      const shape = selectedAlone(env);
      return shape &&
        !press.event.shiftKey &&
        isSecondPress(before, press, unitsOf(env)) &&
        pickedAt(press, env)?.id === shape.id
        ? startingLate(
            press,
            env,
            () => whole(press, env),
            () => goInto(shape, env),
          )
        : pressTheWhole(press, env);
    },
    {
      finish: () => field?.end() ?? false,
      cursor: (sample, env) => (editing || field ? undefined : whole.cursor?.(sample, env)),
      overlay(ctx, scene, env) {
        field?.place();
        (editing ? points : whole).overlay?.(ctx, scene, env);
        wholeWithoutCorners.overlay?.(ctx, scene, env);
      },
    },
  );
  Object.defineProperty(tool, RESIZES_WITH_TWO_FINGERS, { get: () => !editing });
  Object.defineProperty(tool, "adding", {
    get: () => whole.adding,
    set(adding: boolean) {
      whole.adding = adding;
      firstPress = undefined;
      if (adding) edit();
    },
  });
  let asked: { readonly shape: Shape; readonly hasPoints: boolean } | undefined;
  editingOf.set(tool, {
    get on() {
      return !!editing;
    },
    get shows() {
      const env = envNow();
      const shape = env && selectedAlone(env);
      if (!shape) return undefined;
      if (shape.type === "path" && shape.text) return "words";
      if (asked?.shape !== shape) asked = { shape, hasPoints: !!handlesOf(shape, unitsOf(env)) };
      return asked.hasPoints ? "points" : undefined;
    },
    enter(words) {
      const env = envNow();
      const shape = env && selectedAlone(env);
      return !!shape && (!!editing || goInto(shape, env, words));
    },
    leave() {
      const left = !!editing;
      edit();
      return left;
    },
    settle() {
      const env = envNow();
      if (!editing || !env) return;
      const shape = selectedAlone(env);
      if (shape?.id !== editing || !handlesOf(shape, unitsOf(env))) edit();
    },
    connect(env, listener) {
      envNow = env;
      changed = listener;
    },
  });
  return tool;
}
