/**
 * A store for the unit tests of the tools. It keeps the scene as plain data and records what a tool
 * writes, so that a test checks which patches the tool wrote and how they fall into undo steps.
 * It imports nothing from src: the scene format is written out here as far as the tests use it.
 */

export interface Style {
  fillStyle?: string;
  fillRule?: "nonzero" | "evenodd";
  strokeStyle?: string;
  lineWidth?: number;
  lineCap?: "butt" | "round" | "square";
  lineJoin?: "bevel" | "round" | "miter";
  miterLimit?: number;
  lineDash?: readonly number[];
  lineDashOffset?: number;
  globalAlpha?: number;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  blur?: number;
}

export type Matrix = [number, number, number, number, number, number];

/** What a valid `z` looks like in the scene format: 0-9A-Za-z, not ending in "0". */
export const Z_FORMAT = /^[0-9A-Za-z]*[1-9A-Za-z]$/;

interface ShapeBase {
  id: string;
  z: string;
  style: Style;
  transform?: Matrix;
  hidden?: true;
  locked?: true;
}

export interface PathShape extends ShapeBase {
  type: "path";
  d: string;
  text?: { value: string; size: number; family: "sans-serif" | "serif" | "monospace" };
  image?: { src: string; width: number; height: number };
  groups?: readonly string[];
}

export interface StrokeShape extends ShapeBase {
  type: "stroke";
  points: number[];
  pressures?: number[];
}

export type Shape = PathShape | StrokeShape;

export interface Scene {
  schema: 1;
  width: number;
  height: number;
  background?: string;
  shapes: Record<string, Shape>;
}

export type Patch =
  | { op: "put"; shape: Shape }
  | { op: "update"; id: string; props: Record<string, unknown> }
  | { op: "delete"; id: string };

/** What a store gets: a patch, or points added to a stroke with `appendPoints`. */
export type Write = Patch | { op: "append"; id: string; points: number[]; pressures?: number[] };

export interface FakeStore {
  getScene(): Scene;
  apply(patches: Patch | readonly Patch[]): void;
  appendPoints(id: string, points: readonly number[], pressures?: readonly number[]): boolean;
  beginStep(): { commit(): void; cancel(): void };
  onChange(listener: () => void): () => void;
  /**
   * The undo steps written so far, oldest first, each as the writes in it. A write outside a step
   * is a step of its own; a cancelled step, or one that wrote nothing, is not in the list.
   */
  readonly steps: readonly (readonly Write[])[];
  /** Puts the scene back to what it was before the last step, as an undo does, and drops that step. */
  undo(): void;
}

export function withPatches(scene: Scene, patches: readonly Patch[]): Scene {
  return patches.reduce(applyOne, scene);
}

function applyOne(scene: Scene, patch: Patch): Scene {
  const shapes = { ...scene.shapes };
  if (patch.op === "put") {
    shapes[patch.shape.id] = structuredClone(patch.shape);
  } else if (patch.op === "delete") {
    delete shapes[patch.id];
  } else {
    const shape = shapes[patch.id];
    if (!shape) return scene;
    const next: Record<string, unknown> = { ...shape };
    for (const [key, value] of Object.entries(patch.props)) {
      if (value === null) delete next[key];
      else next[key] = structuredClone(value);
    }
    shapes[patch.id] = next as unknown as Shape;
  }
  return { ...scene, shapes };
}

/**
 * Makes a `FakeStore` that starts with `shapes` on a 100 × 100 scene (or the size given).
 * Like the stores of path2draw, an update or a delete of a shape that is not there does nothing,
 * and `appendPoints` to a missing stroke returns `false`. It checks nothing else.
 */
export function fakeStore(
  shapes: readonly Shape[] = [],
  size: { width: number; height: number } = { width: 100, height: 100 },
): FakeStore {
  let scene: Scene = {
    schema: 1,
    ...size,
    shapes: Object.fromEntries(shapes.map((s) => [s.id, structuredClone(s)])),
  };
  const history: { before: Scene; writes: Write[] }[] = [];
  let open: { before: Scene; writes: Write[] } | null = null;
  const listeners = new Set<() => void>();
  const emit = (): void => {
    for (const listener of [...listeners]) listener();
  };
  const write = (w: Write, next: Scene): void => {
    if (open) open.writes.push(w);
    else history.push({ before: scene, writes: [w] });
    scene = next;
    emit();
  };

  return {
    getScene: () => scene,
    apply(input) {
      const patches: readonly Patch[] = Array.isArray(input) ? input : [input as Patch];
      for (const patch of patches) write(structuredClone(patch), applyOne(scene, patch));
    },
    appendPoints(id, points, pressures) {
      const shape = scene.shapes[id];
      if (shape?.type !== "stroke") return false;
      const next: StrokeShape = {
        ...shape,
        points: [...shape.points, ...points],
        ...(pressures ? { pressures: [...(shape.pressures ?? []), ...pressures] } : {}),
      };
      write(
        {
          op: "append",
          id,
          points: [...points],
          ...(pressures ? { pressures: [...pressures] } : {}),
        },
        applyOne(scene, { op: "put", shape: next }),
      );
      return true;
    },
    beginStep() {
      if (open) throw new Error("beginStep: a step is still open");
      const current = { before: scene, writes: [] as Write[] };
      open = current;
      return {
        commit() {
          if (open !== current) return;
          open = null;
          if (current.writes.length > 0) history.push(current);
        },
        cancel() {
          if (open !== current) return;
          open = null;
          scene = current.before;
          emit();
        },
      };
    },
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get steps() {
      return history.map((step) => step.writes);
    },
    undo() {
      const last = open ? undefined : history.pop();
      if (!last) return;
      scene = last.before;
      emit();
    },
  };
}
