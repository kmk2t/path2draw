import { applyPatch, tryApplyPatch } from "./patch.ts";
import { type Issue, unwrap, ValidationError } from "./result.ts";
import { withChanges } from "./shape-changes.ts";
import type { SceneStore } from "./store.ts";
import type { Patch, Scene, ShapeId } from "./types.ts";
import { SCHEMA, sceneAsData, validateScene } from "./validate.ts";

export interface SceneStoreOptions {
  /** The number of undo steps kept. Default 200. */
  historyLimit?: number;
}

/** A `SceneStore` that keeps the scene in memory, with undo and redo. */
export interface MemorySceneStore extends SceneStore {
  applyAsOwnStep(patches: readonly Patch[]): void;
  undo(): void;
  redo(): void;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

/** Checks the points and pressures given to `appendPoints`, against the stroke they are added to. */
function appendIssues(
  hasPressures: boolean,
  points: readonly number[],
  pressures: readonly number[] | undefined,
): Issue[] {
  const issues: Issue[] = [];
  if (points.length === 0 || points.length % 2 !== 0 || !points.every(Number.isFinite)) {
    issues.push({
      path: "points",
      code: "invalid_value",
      message: "must be a non-empty list of finite x, y pairs",
    });
  }
  if (hasPressures !== (pressures !== undefined)) {
    issues.push({
      path: "pressures",
      code: "invalid_value",
      message: hasPressures
        ? "the stroke has pressures, so they must be given"
        : "the stroke has no pressures, so they must not be given",
    });
  } else if (
    pressures &&
    (pressures.length !== points.length / 2 || !pressures.every(Number.isFinite))
  ) {
    issues.push({
      path: "pressures",
      code: "invalid_value",
      message: "must be finite numbers, one for each point",
    });
  }
  return issues;
}

/**
 * Creates a store that keeps the scene in memory.
 * `initial` is a `Scene` (checked; `ValidationError` if invalid), or `{ width, height, background? }` for an empty one.
 */
export function createSceneStore(
  initial: Scene | { width: number; height: number; background?: string },
  options: SceneStoreOptions = {},
): MemorySceneStore {
  const limit = options.historyLimit ?? 200;
  if (typeof limit !== "number") {
    throw new TypeError("historyLimit: pass an integer of 0 or more");
  }
  if (!Number.isInteger(limit) || limit < 0) {
    throw new RangeError("historyLimit: pass an integer of 0 or more");
  }
  let scene: Scene = unwrap(
    validateScene(
      sceneAsData("shapes" in initial ? initial : { ...initial, schema: SCHEMA, shapes: {} }),
    ),
  );
  const listeners = new Set<() => void>();
  const emit = (): void => {
    for (const l of [...listeners]) l();
  };
  const undone: Scene[] = [];
  const redone: Scene[] = [];
  let step: { before: Scene } | null = null;

  const record = (before: Scene): void => {
    if (scene === before) return;
    undone.push(before);
    if (undone.length > limit) undone.shift();
    redone.length = 0;
  };

  return {
    getScene: () => scene,
    apply(input) {
      const patches: readonly Patch[] = Array.isArray(input) ? input : [input as Patch];
      let next = scene;
      for (const patch of patches) {
        const r = tryApplyPatch(next, patch);
        if (!r.ok) throw new ValidationError(r.issues);
        next = r.value;
      }
      if (next === scene) return;
      const before = scene;
      scene = next;
      if (!step) record(before);
      emit();
    },
    applyAsOwnStep(patches) {
      let next = scene;
      for (const patch of patches) {
        const r = tryApplyPatch(next, patch);
        if (!r.ok) throw new ValidationError(r.issues);
        next = r.value;
      }
      if (next === scene) return;
      const before = scene;
      scene = next;
      if (step) {
        let under = step.before;
        for (const patch of patches) {
          const r = tryApplyPatch(under, patch);
          if (r.ok) under = r.value;
        }
        if (under !== step.before) {
          undone.push(step.before);
          if (undone.length > limit) undone.shift();
          redone.length = 0;
          step.before = under;
        }
      } else record(before);
      emit();
    },
    appendPoints(id: ShapeId, points, pressures) {
      const shape = Object.hasOwn(scene.shapes, id) ? scene.shapes[id] : undefined;
      if (shape?.type !== "stroke") return false;
      const issues = appendIssues(shape.pressures !== undefined, points, pressures);
      if (issues.length > 0) throw new ValidationError(issues);
      const before = scene;
      scene = applyPatch(scene, {
        op: "update",
        id,
        props: {
          points: [...shape.points, ...points],
          ...(pressures ? { pressures: [...(shape.pressures ?? []), ...pressures] } : {}),
        },
      });
      if (!step) record(before);
      emit();
      return true;
    },
    beginStep() {
      if (step) throw new Error("beginStep: an operation is still open");
      const current = { before: scene };
      step = current;
      return {
        commit() {
          if (step !== current) return;
          step = null;
          if (scene === current.before) return;
          record(current.before);
          emit();
        },
        cancel() {
          if (step !== current) return;
          step = null;
          if (scene === current.before) return;
          scene = current.before;
          emit();
        },
      };
    },
    writeOutsideHistory(changes) {
      const write = (s: Scene): Scene => {
        const shapes = withChanges(s.shapes, changes);
        return shapes === s.shapes ? s : { ...s, shapes };
      };
      for (const list of [undone, redone]) list.splice(0, list.length, ...list.map(write));
      const before = scene;
      const stepChangedNothing = step?.before === before;
      scene = write(scene);
      if (step) step.before = stepChangedNothing ? scene : write(step.before);
      if (scene !== before) emit();
    },
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    undo() {
      const before = step ? undefined : undone.pop();
      if (!before) return;
      redone.push(scene);
      scene = before;
      emit();
    },
    redo() {
      const after = step ? undefined : redone.pop();
      if (!after) return;
      undone.push(scene);
      scene = after;
      emit();
    },
    get canUndo() {
      return !step && undone.length > 0;
    },
    get canRedo() {
      return !step && redone.length > 0;
    },
  };
}
