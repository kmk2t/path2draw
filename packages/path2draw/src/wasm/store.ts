import { checkedHistoryLimit } from "../core/history-limit.ts";
import { newShapeId } from "../core/id.ts";
import type { MemorySceneStore, SceneStoreOptions } from "../core/memory-store.ts";
import { type Issue, ValidationError } from "../core/result.ts";
import type { Patch, Scene, SceneData, Shape, ShapeId } from "../core/types.ts";
import { sceneAsData } from "../core/validate.ts";
import type { Erasing } from "../pointer/eraser.ts";
import type { OutlineTest } from "../pointer/hit.ts";
import type { DrawingModule, Known } from "./module.ts";
import { WasmPainter } from "./painter.ts";

const REFUSED = 2;
const CAN_UNDO = 1;
const CAN_REDO = 2;

/** What the listeners of a drawing do not know yet */
export interface News {
  readonly gone: readonly ShapeId[];
  readonly made: readonly Shape[];
}

/** What a canvas asks of a drawing in a module, so that it need not look at every shape itself */
export interface DrawingInModule {
  readonly sheet: Pick<Scene, "width" | "height" | "background">;
  readonly painter: WasmPainter;
  /** A `z` above those of all shapes */
  topZ(): string;
  /** A tool is pressed, or it is let go */
  press(isPressed: boolean): void;
  /** The ids of the shapes that came into the drawing since the press */
  addedByPress(): readonly ShapeId[];
  /** Shows patches that are not written, which leave frozen shapes alone, and hidden and locked ones but for those of `along` */
  setDraft(patches: readonly Patch[], along: readonly ShapeId[]): void;
  /** The drawing with these patches */
  shown(): Scene;
  freeze(ids: Iterable<ShapeId>): void;
  isHit: OutlineTest;
  /** Starts to erase. `isPart`: only what the eraser touches of a line */
  erase(radius: number, isPart: boolean, selected: readonly ShapeId[]): Erasing;
  /** The topmost shape at a point that may be changed */
  pick(x: number, y: number, tolerance: number, selected: readonly ShapeId[]): Shape | undefined;
  news(): News;
  /** As `news`, for what the press shows now, without the shape `hidden` */
  newsOfPress(hidden: ShapeId): News;
  /** As `news`, for these shapes only */
  newsOf(ids: readonly ShapeId[]): News;
}

export interface WasmStore extends MemorySceneStore {
  readonly inModule: DrawingInModule;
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
 * The store of `createSceneStore` with the drawing in `module`, which has no other. `data` is a
 * drawing as it is saved. `isFile`: it may be from another version of path2draw, and lines that are
 * kept as points become paths.
 */
export function createWasmStore(
  module: DrawingModule,
  data: SceneData | unknown,
  options: SceneStoreOptions = {},
  isFile = false,
): WasmStore {
  const historyLimit = checkedHistoryLimit(options.historyLimit);
  const wasm = module.exports;
  const listeners = new Set<() => void>();
  const outcome = (code: number): boolean => {
    if (code !== REFUSED) return code !== 0;
    const issues = module.answer();
    throw new ValidationError(
      Array.from(
        { length: issues.count() },
        (): Issue => ({ path: issues.text(), code: issues.text(), message: issues.text() }),
      ),
    );
  };

  let scene: Scene | null = null;
  const known = new Map<number, Known>();

  const readSheet = (): DrawingInModule["sheet"] => {
    wasm.sheet();
    const from = module.answer();
    const [width, height] = [from.number(), from.number()];
    const background = from.value() as string | undefined;
    return {
      width: width || Number.POSITIVE_INFINITY,
      height: height || Number.POSITIVE_INFINITY,
      ...(background !== undefined && { background }),
    };
  };
  const sync = (): Scene => {
    wasm.changes();
    const changes = module.answer();
    for (let i = changes.count(); i > 0; i--) known.delete(changes.count());
    for (let i = changes.count(); i > 0; i--) {
      const shape = module.readShape(changes);
      known.set(shape.number, shape);
    }
    const shapes = [...known.values()].sort((a, b) => a.born - b.born);
    return {
      schema: 2,
      ...sheet,
      shapes: Object.fromEntries(shapes.map(({ shape }) => [shape.id, shape])),
    };
  };
  const emitIf = (isChanged: boolean): void => {
    if (!isChanged) return;
    scene = null;
    for (const listener of [...listeners]) listener();
  };

  const open = (given: unknown, isFile: boolean): void => {
    const bytes = module.send((to) => to.value(given));
    outcome(wasm.open(bytes, isFile, historyLimit));
    Object.values((given as SceneData).shapes).forEach((shape, number) => {
      // A line that is kept as points became another shape
      if (!isFile || shape.type !== "stroke") module.adopt(number, shape);
    });
  };
  open(isFile ? cloned(data) : data, isFile);
  const sheet = readSheet();
  let frozen: readonly ShapeId[] = [];
  // The history, an open step and a draft are lost
  module.onRestart = (rescued) => {
    const shapes = Object.fromEntries(rescued.map((shape) => [shape.id, shape]));
    known.clear();
    scene = null;
    open(sceneAsData({ schema: 2, ...sheet, shapes }), false);
    inModule.freeze(frozen);
    inModule.painter.clear();
    queueMicrotask(() => emitIf(true));
  };

  const write = (patches: readonly unknown[], isOwnStep: boolean): void => {
    const bytes = module.send((to) => to.values(patches));
    emitIf(outcome(wasm.apply(bytes, isOwnStep)));
  };
  const sendIds = (ids: readonly ShapeId[]): number => module.send((to) => to.texts(ids));
  const readNews = (): News => {
    const from = module.answer();
    return {
      gone: Array.from({ length: from.count() }, () => from.text()),
      made: Array.from({ length: from.count() }, () => module.readShape(from).shape),
    };
  };
  /** The answer, with a new id for each shape whose id is empty */
  const readPatches = (): readonly Patch[] => {
    const from = module.answer();
    return Array.from({ length: from.count() }, () => {
      const patch = from.value() as Patch;
      return patch.op === "put" && !patch.shape.id
        ? { ...patch, shape: { ...patch.shape, id: newShapeId() } }
        : patch;
    });
  };
  const inModule: DrawingInModule = {
    sheet,
    painter: new WasmPainter(module),
    topZ() {
      wasm.top_z();
      return module.answer().text();
    },
    press: (isPressed) => wasm.press(isPressed),
    addedByPress() {
      wasm.added_by_press();
      const from = module.answer();
      return Array.from({ length: from.count() }, () => from.text());
    },
    setDraft(patches, along) {
      const bytes = module.send((to) => {
        to.values(patches);
        to.texts(along);
      });
      wasm.set_draft(bytes);
    },
    shown() {
      const scene = store.getScene();
      wasm.drafted();
      const { gone, made } = readNews();
      const shapes = { ...scene.shapes };
      for (const id of gone) delete shapes[id];
      for (const shape of made) shapes[shape.id] = shape;
      return { ...scene, shapes };
    },
    freeze(ids) {
      frozen = [...ids];
      wasm.freeze(sendIds(frozen));
    },
    isHit: (shape, x, y, tolerance) => module.isHit(shape, x, y, tolerance),
    erase(radius, isPart, selected) {
      wasm.erase_begin(sendIds(selected), radius, isPart);
      return {
        to: (x, y) => (wasm.erase_to(x, y) ? readPatches() : undefined),
        end() {
          wasm.erase_end();
          return readPatches();
        },
      };
    },
    pick(x, y, tolerance, selected) {
      const picked = wasm.pick(sendIds(selected), x, y, tolerance);
      if (!picked) return undefined;
      store.getScene();
      return module.shapeAt(picked - 1, false);
    },
    news() {
      wasm.news();
      return readNews();
    },
    newsOfPress(hidden) {
      wasm.news_of_press(module.send((to) => to.text(hidden)));
      return readNews();
    },
    newsOf(ids) {
      wasm.news_of(sendIds(ids));
      return readNews();
    },
  };
  const store: WasmStore = {
    inModule,
    getScene() {
      scene ??= sync();
      return scene;
    },
    apply: (input) => write(Array.isArray(input) ? input : [input], false),
    applyAsOwnStep: (patches) => write(patches, true),
    appendPoints(id, points, pressures) {
      const bytes = module.send((to) => {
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
      const bytes = module.send((to) => {
        to.count(all.length);
        for (const [id, shape] of all) {
          to.text(id);
          const serial = shape && module.serialOf(shape);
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
  return store;
}
