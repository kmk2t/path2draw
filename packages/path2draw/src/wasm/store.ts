import { sceneAsData } from "../core/data.ts";
import { checkedHistoryLimit } from "../core/history-limit.ts";
import { newShapeId } from "../core/id.ts";
import { ValidationError } from "../core/result.ts";
import type { Patch, Scene, SceneData, Shape, ShapeId } from "../core/types.ts";
import type { Arranger, Arranging, Frames } from "../pointer/arrange.ts";
import type { Erasing } from "../pointer/eraser.ts";
import type { SelectionBox } from "../pointer/frame.ts";
import type { Item, Refused, Rewritten } from "../pointer/item.ts";
import type { PathMaker } from "../pointer/points.ts";
import type { LiveMoment, MotionsOfDrawing } from "../pointer/tool.ts";
import { type Reader, readIssues, type Writer } from "./codec.ts";
import type { DrawingModule, Known } from "./module.ts";
import { WasmPainter, writeMoment } from "./painter.ts";
import { pathsIn } from "./paths.ts";
import { type RenderToSVGOptions, svgOf } from "./svg.ts";

const REFUSED = 2;
const CAN_UNDO = 1;
const CAN_REDO = 2;
const PINCHES = 6;
const NEEDS_IDS = 1;
const WRITTEN = 3;
const REGROUPINGS = ["group", "ungroup", "duplicate", "remove", "align"] as const;
const FAULTS = ["path", "group", "target", "invalid"] as const;

/** What the listeners of a drawing do not know yet */
export interface News {
  readonly gone: readonly ShapeId[];
  readonly made: readonly Shape[];
}

/** What a canvas asks of a drawing in a module, so that it need not look at every shape itself */
export interface DrawingInModule {
  readonly sheet: Pick<Scene, "width" | "height" | "background">;
  readonly painter: Pick<WasmPainter, "clear" | "area" | "atRest">;
  draw: WasmPainter["draw"];
  readonly motions: MotionsOfDrawing;
  /** `plays`: it plays once, or again and again. Then it is `undefined` when nothing moves */
  svg(options?: RenderToSVGOptions, plays?: boolean): string | undefined;
  /** Asks `moments` what moves each time before it draws, or looks for what is at a place */
  follow(moments: () => readonly LiveMoment[]): void;
  /** A `z` above those of all shapes */
  topZ(): string;
  /** A tool is pressed, or it is let go */
  press(isPressed: boolean): void;
  /** The ids of the shapes that came into the drawing since the press */
  addedByPress(): readonly ShapeId[];
  /** Shows patches that are not written, which leave frozen shapes alone, and hidden and locked ones but for those of `along` */
  setDraft(patches: readonly Patch[], along: readonly ShapeId[]): void;
  /** As `setDraft`, for patches that come before those, and stay when they change */
  holdDraft(patches: readonly Patch[]): void;
  /** The drawing with these patches */
  shown(): Scene;
  freeze(ids: Iterable<ShapeId>): void;
  /** Whether a point hits a shape, which need not be one of the drawing */
  isHit: DrawingModule["isHit"];
  /** Starts to erase. `isPart`: only what the eraser touches of a line */
  erase(radius: number, isPart: boolean, selected: readonly ShapeId[]): Erasing;
  /** The topmost shape at a point that may be changed */
  pick(x: number, y: number, tolerance: number, selected: readonly ShapeId[]): Shape | undefined;
  /** Whether the module knows that these are there and may all be changed */
  areSelectable(selected: readonly ShapeId[]): boolean;
  arranger(selected: readonly ShapeId[]): Arranger;
  /** The boxes around the selected shapes as they are shown */
  frames(selected: readonly ShapeId[], unitsPerCssPx: number): Frames;
  readonly paths: PathMaker;
  applyAsOwnStep(patches: readonly Patch[]): void;
  /**
   * What writes the items, which are checked as far as that needs no drawing. `writes`: they are
   * written at once, as by `applyAsOwnStep`, and there are no patches
   */
  update(items: readonly Item[], writes: boolean): Rewritten | Refused;
  /**
   * What groups, copies, moves or removes the shapes with these ids, or those of these groups.
   * `duplicate`: moved by `a` and `b`. `align`: along the axis `a` to the place `b`, or apart from
   * each other without one
   */
  regroup(
    what: (typeof REGROUPINGS)[number],
    ids: readonly string[],
    a?: number,
    b?: number,
  ): Rewritten;
  /** The ids with those of groups replaced by those of their shapes */
  shapeIds(ids: readonly string[], onlySelectable: boolean): readonly ShapeId[];
  news(): News;
  /** Nobody asks for the news up to now */
  skipNews(): void;
  /** For what is kept of the shapes that are shown: those that are gone since the last time, and whether an image is another one */
  sinceKept(): { readonly gone: readonly ShapeId[]; readonly isImageChanged: boolean };
  /** As `news`, for what the press shows now, without the shape `hidden` */
  newsOfPress(hidden: ShapeId): News;
  /** As `news`, for these shapes only */
  newsOf(ids: readonly ShapeId[]): News;
}

export interface SceneStoreOptions {
  /** The number of undo steps kept. Default 200. */
  historyLimit?: number;
}

/** Shapes of the scene by id to write whole (the scene's form of `ShapeChanges`): a shape to put, `null` to remove one. */
type SceneShapeChanges = Readonly<Record<ShapeId, Shape | null>>;

/** A drawing and its history, which a module has */
export interface WasmStore {
  getScene(): Scene;
  /** Write patches. Throws `ValidationError`, and writes nothing, if any patch is invalid. */
  apply(patches: Patch | readonly Patch[]): void;
  /**
   * Add points to a stroke that is being drawn. Returns `false` if the stroke no longer exists.
   * Throws `ValidationError` if the points or pressures are invalid.
   */
  appendPoints(id: ShapeId, points: readonly number[], pressures?: readonly number[]): boolean;
  /** Everything written until `commit()` is one undo step. `cancel()` reverts it and leaves no history. */
  beginStep(): { commit(): void; cancel(): void };
  /**
   * Writes patches as an undo step of their own, also while a step of `beginStep` is open: they
   * are written under that step too, so that its `cancel()` keeps them and its undo leaves them.
   * Throws `ValidationError`, and writes nothing, if any patch is invalid.
   */
  applyAsOwnStep(patches: readonly Patch[]): void;
  /**
   * Writes shapes whole (`null` removes one) into the scene, the open step and every scene of the
   * history, without an undo step of its own: undo, redo and `cancel()` keep what it wrote, and
   * `canUndo` and `canRedo` stay as they are. Tells the listeners once if the scene changed.
   */
  writeOutsideHistory(changes: SceneShapeChanges): void;
  /** Returns a function that removes the listener. */
  onChange(listener: () => void): () => void;
  undo(): void;
  redo(): void;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly inModule: DrawingInModule;
}

/** What `plainCopy` gives of anything but plain data */
const NOT_PLAIN = Symbol();
/** As deep as no drawing is */
const DEEPEST_COPIED = 16;

/** A copy of what JSON can hold, which shares the texts. Much quicker than a clone by the browser */
function plainCopy(value: unknown, depth = 0): unknown {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value === null) return value;
  if (typeof value !== "object" || depth === DEEPEST_COPIED) return NOT_PLAIN;
  const proto = Object.getPrototypeOf(value);
  if (Array.isArray(value)) {
    if (proto !== Array.prototype) return NOT_PLAIN;
    const list: unknown[] = [];
    for (let i = 0; i < value.length; i++) {
      const copy = plainCopy(value[i], depth + 1);
      if (copy === NOT_PLAIN) return NOT_PLAIN;
      list.push(copy);
    }
    return list;
  }
  if (proto !== Object.prototype && proto !== null) return NOT_PLAIN;
  const object: Record<string, unknown> = {};
  for (const name of Object.keys(value)) {
    const copy = plainCopy((value as Record<string, unknown>)[name], depth + 1);
    if (copy === NOT_PLAIN || name === "__proto__") return NOT_PLAIN;
    object[name] = copy;
  }
  return object;
}

/** A function makes the whole of it no data, and an instance of a class becomes a plain object */
function cloned(data: unknown): unknown {
  try {
    const copy = plainCopy(data);
    return copy === NOT_PLAIN ? structuredClone(data) : copy;
  } catch {
    return undefined;
  }
}

/**
 * A store with the drawing in `module`, which has no other. `data` is a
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
    throw new ValidationError(readIssues(module.answer()));
  };

  let scene: Scene | null = null;
  const known = new Map<number, Known>();
  /** The shapes of the last scene, and the last one that came into it */
  let before: Scene["shapes"] = {};
  let lastBorn = 0;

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
    const shapes = { ...before };
    for (let i = changes.count(); i > 0; i--) {
      const number = changes.count();
      delete shapes[(known.get(number) as Known).shape.id];
      known.delete(number);
    }
    // The shapes are in the order in which they came. One that comes back was there before others
    let isInOrder = true;
    for (let i = changes.count(); i > 0; i--) {
      const made = module.readShape(changes);
      const old = known.get(made.number);
      known.set(made.number, made);
      if (old && (old.born !== made.born || old.shape.id !== made.shape.id)) isInOrder = false;
      if (!old && made.born < lastBorn) isInOrder = false;
      lastBorn = Math.max(lastBorn, made.born);
      shapes[made.shape.id] = made.shape;
    }
    before = isInOrder ? shapes : inOrder();
    return { schema: 2, ...sheet, shapes: before };
  };
  const inOrder = (): Scene["shapes"] => {
    const all = [...known.values()].sort((a, b) => a.born - b.born);
    return Object.fromEntries(all.map(({ shape }) => [shape.id, shape]));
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
    before = {};
    lastBorn = 0;
    scene = null;
    selectedNow = undefined;
    open(sceneAsData({ schema: 2, ...sheet, shapes }), false);
    inModule.freeze(frozen);
    inModule.painter.clear();
    wasLive = false;
    queueMicrotask(() => emitIf(true));
  };

  const write = (patches: readonly unknown[], isOwnStep: boolean): void => {
    const bytes = module.send((to) => to.values(patches));
    emitIf(outcome(wasm.apply(bytes, isOwnStep)));
  };
  /** The ids that the module has as the selected ones */
  let selectedNow: readonly ShapeId[] | undefined;
  const select = (ids: readonly ShapeId[]): void => {
    if (ids === selectedNow) return;
    wasm.select(sendIds(ids));
    selectedNow = ids;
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
  const readPatches = (from = module.answer()): readonly Patch[] => {
    return Array.from({ length: from.count() }, () => {
      const patch = from.value() as Patch;
      return patch.op === "put" && !patch.shape.id
        ? { ...patch, shape: { ...patch.shape, id: newShapeId() } }
        : patch;
    });
  };
  const readIds = (from = module.answer()): readonly ShapeId[] =>
    Array.from({ length: from.count() }, () => from.text());
  const readFrame = (from: Reader): SelectionBox => {
    const number = () => from.number();
    return {
      matrix: [number(), number(), number(), number(), number(), number()],
      scale: number(),
      minX: number(),
      minY: number(),
      maxX: number(),
      maxY: number(),
      gap: number(),
    };
  };
  /** Calls until there are enough new ids, and reads what there is to write */
  const rewritten = (
    newIds: number,
    send: (to: Writer) => void,
    call: (bytes: number) => number,
  ): Rewritten | Refused => {
    const bytes = module.send((to) => {
      to.texts(Array.from({ length: newIds }, newShapeId));
      send(to);
    });
    const code = call(bytes);
    if (code === NEEDS_IDS) return rewritten(newIds * 2 + 1, send, call);
    const from = module.answer();
    if (code === REFUSED) {
      const at = from.count();
      const fault = FAULTS[from.byte()] as (typeof FAULTS)[number];
      if (fault === "invalid") return { at, fault, issues: readIssues(from) };
      return fault === "path" ? { at, fault } : { at, fault, name: from.text() };
    }
    const done = { ids: readIds(from), patches: readPatches(from) };
    emitIf(code === WRITTEN);
    return done;
  };
  const arranging = (isBegun: number): Arranging | undefined => {
    if (!isBegun) return undefined;
    return {
      to(x, y, snaps) {
        wasm.drag_to(x, y, snaps);
        return "shown";
      },
      end(x, y, snaps) {
        emitIf(outcome(wasm.drag_end(x, y, snaps)));
      },
      cancel: () => wasm.drag_cancel(),
    };
  };
  const painter = new WasmPainter(module);
  let moments: () => readonly LiveMoment[] = () => [];
  let wasLive = false;
  const followLive = (): void => {
    const [now, before] = moments();
    if (!now && !wasLive) return;
    wasLive = !!now;
    const bytes = module.send((to) => {
      writeMoment(to, now);
      writeMoment(to, before);
    });
    wasm.set_live(bytes);
  };
  const inModule: DrawingInModule = {
    sheet,
    painter,
    draw(ctx, frame, ...given) {
      followLive();
      select(frame.selected);
      return painter.draw(ctx, frame, ...given);
    },
    motions: {
      times(only, held = []) {
        const bytes = module.send((to) => {
          to.byte(only === undefined ? 0 : 1);
          if (only !== undefined) to.text(only);
          to.texts(held);
        });
        wasm.motions(bytes);
        const from = module.answer();
        const [seconds, endless] = [from.number(), from.number() !== 0];
        return { seconds, endless, round: from.number(), isMoving: from.number() !== 0 };
      },
      frame: (playing, live) => painter.frame(playing, live),
    },
    svg: (options, plays) => svgOf(module, options, plays),
    follow(next) {
      moments = next;
    },
    topZ() {
      wasm.top_z();
      return module.answer().text();
    },
    press: (isPressed) => wasm.press(isPressed),
    addedByPress() {
      wasm.added_by_press();
      return readIds();
    },
    setDraft(patches, along) {
      const bytes = module.send((to) => {
        to.values(patches);
        to.texts(along);
      });
      wasm.set_draft(bytes);
    },
    holdDraft: (patches) => wasm.hold_draft(module.send((to) => to.values(patches))),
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
      select(selected);
      wasm.erase_begin(radius, isPart);
      return {
        to(x, y) {
          followLive();
          const more = wasm.erase_to(x, y);
          if (more === 0) return undefined;
          wasm.erase_show(sendIds(Array.from({ length: more - 1 }, newShapeId)));
          return "shown";
        },
        end() {
          emitIf(outcome(wasm.erase_end()));
        },
      };
    },
    pick(x, y, tolerance, selected) {
      followLive();
      select(selected);
      const picked = wasm.pick(x, y, tolerance);
      if (!picked) return undefined;
      store.getScene();
      return module.shapeAt(picked - 1, false);
    },
    areSelectable(selected) {
      select(selected);
      return wasm.are_selectable() !== 0;
    },
    arranger: (selected) => ({
      grabbed({ x, y }, range, units, { resize, rotate }) {
        select(selected);
        const handle = wasm.grabbed(x, y, range, units, resize, rotate);
        return handle ? handle - 1 : undefined;
      },
      pressed({ x, y }, tolerance, isSecond) {
        followLive();
        select(selected);
        wasm.press_at(x, y, tolerance, isSecond);
        const from = module.answer();
        const [whole, further] = [readIds(from), readIds(from)];
        return { ...(whole.length && { whole }), ...(further.length && { further }) };
      },
      touchedBy(a, b) {
        const [left, right] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
        const [top, bottom] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
        followLive();
        select(selected);
        wasm.touched_by(left, top, right, bottom);
        return readIds();
      },
      drag(ids, { x, y }, units, handle = -1) {
        select(ids);
        return arranging(wasm.drag_begin(handle + 1, x, y, 0, 0, units));
      },
      pinch(ids, [a, b], units) {
        select(ids);
        return arranging(wasm.drag_begin(PINCHES, a.x, a.y, b.x, b.y, units));
      },
    }),
    frames(selected, unitsPerCssPx) {
      select(selected);
      wasm.frames(unitsPerCssPx);
      const from = module.answer();
      const read = () => {
        const frames: SelectionBox[] = [];
        for (let i = from.count(); i > 0; i--) frames.push(readFrame(from));
        return frames;
      };
      const [[all = null], [around = null], parts] = [read(), read(), read()];
      return { all, around, parts };
    },
    paths: pathsIn(module),
    applyAsOwnStep: (patches) => write(patches, true),
    update: (items, writes) =>
      rewritten(
        items.filter(({ id }) => id === undefined).length,
        (to) => to.values(items),
        (bytes) => wasm.update(bytes, writes),
      ),
    regroup(what, ids, a = 0, b = Number.NaN) {
      const done = rewritten(
        what === "duplicate" ? 2 * ids.length : 1,
        (to) => to.texts(ids),
        (bytes) => wasm.regroup(bytes, REGROUPINGS.indexOf(what), a, b),
      );
      if ("fault" in done) throw new ValidationError(done.issues ?? []);
      return done;
    },
    shapeIds(ids, onlySelectable) {
      wasm.shape_ids(sendIds(ids), onlySelectable);
      return readIds();
    },
    skipNews: () => wasm.skip_news(),
    sinceKept() {
      const isImageChanged = wasm.since_kept() !== 0;
      return { gone: readIds(), isImageChanged };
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
    applyAsOwnStep: inModule.applyAsOwnStep,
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
