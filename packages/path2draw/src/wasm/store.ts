import type { MemorySceneStore, SceneStoreOptions } from "../core/memory-store.ts";
import { type Issue, ValidationError } from "../core/result.ts";
import type { Scene, SceneData, Shape, ShapeId } from "../core/types.ts";
import { Reader, Writer } from "./codec.ts";

interface Exports {
  memory: WebAssembly.Memory;
  room(bytes: number): number;
  answer(): number;
  names(): void;
  open(bytes: number, isFile: boolean, limit: number): number;
  apply(bytes: number, isOwnStep: boolean): number;
  append_points(bytes: number): number;
  begin_step(): number;
  commit_step(step: number): number;
  cancel_step(step: number): number;
  undo(): number;
  redo(): number;
  can_travel(): number;
  write_outside_history(bytes: number): number;
  changes(): void;
  sheet(): void;
}

const REFUSED = 2;
const CAN_UNDO = 1;
const CAN_REDO = 2;

interface Known {
  shape: Shape;
  serial: number;
  /** The shapes are in this order in the scene, as they came into it */
  born: number;
}

/** A function makes the whole of it no data, and an instance of a class becomes a plain object */
function cloned(data: unknown): unknown {
  try {
    return structuredClone(data);
  } catch {
    return undefined;
  }
}

/**
 * The store of `createSceneStore` with the drawing in a module of its own. `data` is a drawing as it
 * is saved. `isFile`: it may be from another version of path2draw, and lines that are kept as points
 * become paths.
 */
export function createWasmStore(
  module: WebAssembly.Module,
  data: SceneData | unknown,
  { historyLimit = 200 }: SceneStoreOptions = {},
  isFile = false,
): MemorySceneStore {
  const wasm = new WebAssembly.Instance(module).exports as unknown as Exports;
  let names: readonly string[] = [];
  const answer = (): Reader => {
    const place = wasm.answer();
    const [start, length] = new Uint32Array(wasm.memory.buffer, place, 2) as unknown as number[];
    return new Reader(new Uint8Array(wasm.memory.buffer, start, length), names);
  };
  wasm.names();
  const sent = answer();
  names = Array.from({ length: sent.count() }, () => sent.text());
  const writer = new Writer(names);

  const send = (work: (writer: Writer) => void): number => {
    const bytes = writer.bytesOf(work);
    const at = wasm.room(bytes.length);
    new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes);
    return bytes.length;
  };
  const listeners = new Set<() => void>();
  const outcome = (code: number): boolean => {
    if (code !== REFUSED) return code !== 0;
    const issues = answer();
    throw new ValidationError(
      Array.from(
        { length: issues.count() },
        (): Issue => ({ path: issues.text(), code: issues.text(), message: issues.text() }),
      ),
    );
  };

  let scene: Scene | null = null;
  const known = new Map<ShapeId, Known>();
  const serials = new WeakMap<object, number>();

  const sync = (): Scene => {
    wasm.sheet();
    const sheet = answer();
    const [width, height] = [sheet.number(), sheet.number()];
    const background = sheet.value() as string | undefined;
    wasm.changes();
    const changes = answer();
    for (let i = changes.count(); i > 0; i--) known.delete(changes.text());
    for (let i = changes.count(); i > 0; i--) {
      const [serial, born] = [changes.number(), changes.number()];
      const shape = changes.object() as unknown as Shape;
      serials.set(shape, serial);
      known.set(shape.id, { shape, serial, born });
    }
    const shapes = [...known.values()].sort((a, b) => a.born - b.born);
    return {
      schema: 2,
      width: width || Number.POSITIVE_INFINITY,
      height: height || Number.POSITIVE_INFINITY,
      ...(background !== undefined && { background }),
      shapes: Object.fromEntries(shapes.map(({ shape }) => [shape.id, shape])),
    };
  };
  const emitIf = (isChanged: boolean): void => {
    if (!isChanged) return;
    scene = null;
    for (const listener of [...listeners]) listener();
  };

  const given = isFile ? cloned(data) : data;
  outcome(
    wasm.open(
      send((to) => to.value(given)),
      isFile,
      historyLimit,
    ),
  );

  const write = (patches: readonly unknown[], isOwnStep: boolean): void => {
    const bytes = send((to) => to.values(patches));
    emitIf(outcome(wasm.apply(bytes, isOwnStep)));
  };
  return {
    getScene() {
      scene ??= sync();
      return scene;
    },
    apply: (input) => write(Array.isArray(input) ? input : [input], false),
    applyAsOwnStep: (patches) => write(patches, true),
    appendPoints(id, points, pressures) {
      const bytes = send((to) => {
        to.text(id);
        to.byte(pressures ? 1 : 0);
        to.numbers(points);
        if (pressures) to.numbers(pressures);
      });
      const isThere = outcome(wasm.append_points(bytes));
      emitIf(isThere);
      return isThere;
    },
    beginStep() {
      const step = wasm.begin_step();
      if (!step) throw new Error("beginStep: an operation is still open");
      return {
        commit: () => emitIf(wasm.commit_step(step) !== 0),
        cancel: () => emitIf(wasm.cancel_step(step) !== 0),
      };
    },
    writeOutsideHistory(changes) {
      const all = Object.entries(changes);
      const bytes = send((to) => {
        to.count(all.length);
        for (const [id, shape] of all) {
          to.text(id);
          const serial = shape && serials.get(shape);
          to.byte(!shape ? 0 : serial ? 1 : 2);
          if (serial) to.number(serial);
          else if (shape) to.object(shape);
        }
      });
      emitIf(wasm.write_outside_history(bytes) !== 0);
    },
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    undo: () => emitIf(wasm.undo() !== 0),
    redo: () => emitIf(wasm.redo() !== 0),
    get canUndo() {
      return (wasm.can_travel() & CAN_UNDO) !== 0;
    },
    get canRedo() {
      return (wasm.can_travel() & CAN_REDO) !== 0;
    },
  };
}
