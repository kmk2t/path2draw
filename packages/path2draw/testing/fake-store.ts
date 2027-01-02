/**
 * A store for the unit tests of the tools. It is the store of a drawing, and records what a tool
 * writes, so that a test checks which patches the tool wrote and how they fall into undo steps.
 * The scene format is written out here as far as the tests use it.
 */
import { newModule } from "../src/wasm/shared.ts";
import { createWasmStore } from "../src/wasm/store.ts";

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
  schema: 1 | 2;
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

type Store = ReturnType<typeof createWasmStore>;

export interface FakeStore
  extends Pick<Store, "inModule" | "onChange" | "appendPoints" | "beginStep"> {
  getScene(): Scene;
  apply(patches: Patch | readonly Patch[]): void;
  /**
   * The undo steps written so far, oldest first, each as the writes in it. A write outside a step
   * is a step of its own; a cancelled step, or one that wrote nothing, is not in the list.
   */
  readonly steps: readonly (readonly Write[])[];
  /** Takes back the last step, and drops it from `steps` */
  undo(): void;
}

/** What a tool let the module write by itself, as patches */
function patchesBetween(before: Scene, after: Scene): Patch[] {
  const gone = Object.keys(before.shapes).filter((id) => !after.shapes[id]);
  const made = Object.values(after.shapes).filter((shape) => shape !== before.shapes[shape.id]);
  return [
    ...gone.map((id) => ({ op: "delete" as const, id })),
    ...made.map((shape): Patch => {
      const old = before.shapes[shape.id];
      if (!old) return { op: "put", shape };
      const isNew = ([name, value]: [string, unknown]) =>
        JSON.stringify(value) !== JSON.stringify(old[name as keyof Shape]);
      const props = Object.fromEntries(Object.entries(shape).filter(isNew));
      return { op: "update", id: shape.id, props };
    }),
  ];
}

/** The store of a drawing that starts with `shapes` on a 100 × 100 sheet (or the size given). */
export function fakeStore(
  shapes: readonly Shape[] = [],
  size: { width: number; height: number } = { width: 100, height: 100 },
): FakeStore {
  const all = Object.fromEntries(shapes.map((shape) => [shape.id, structuredClone(shape)]));
  const store = createWasmStore(newModule(), { schema: 2, ...size, shapes: all });
  const steps: Write[][] = [];
  let open: Write[] | null = null;
  const note = (...writes: Write[]): void => {
    if (open) open.push(...writes);
    else steps.push(...writes.map((one) => [one]));
  };
  // What is written through this store is noted as it is, and the rest as what it changed
  let isNoted = false;
  let known = store.getScene() as Scene;
  const noting = <T>(write: () => T): T => {
    isNoted = true;
    try {
      return write();
    } finally {
      isNoted = false;
    }
  };
  store.onChange(() => {
    const before = known;
    known = store.getScene() as Scene;
    if (!isNoted) steps.push(patchesBetween(before, known));
  });
  return {
    inModule: store.inModule,
    getScene: () => store.getScene() as Scene,
    apply(input) {
      const patches = [input].flat() as Patch[];
      noting(() => store.apply(patches as Parameters<Store["apply"]>[0]));
      note(...structuredClone(patches));
    },
    appendPoints(id, points, pressures) {
      const isThere = noting(() => store.appendPoints(id, points, pressures));
      const more = pressures && { pressures: [...pressures] };
      if (isThere) note({ op: "append", id, points: [...points], ...more });
      return isThere;
    },
    beginStep() {
      const step = store.beginStep();
      const writes: Write[] = [];
      open = writes;
      const close = (): void => {
        if (open === writes) open = null;
      };
      return {
        commit() {
          if (open === writes && writes.length > 0) steps.push(writes);
          close();
          noting(step.commit);
        },
        cancel() {
          close();
          noting(step.cancel);
        },
      };
    },
    onChange: store.onChange,
    get steps() {
      return steps;
    },
    undo() {
      steps.pop();
      noting(store.undo);
    },
  };
}
