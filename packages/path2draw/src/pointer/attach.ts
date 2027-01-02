import { renderToBlob } from "../canvas/blob.ts";
import { clearScene } from "../canvas/draw.ts";
import { createImageStore } from "../canvas/images.ts";
import { StillLayers } from "../canvas/still-layers.ts";
import type { Bounds } from "../core/bounds.ts";
import { sceneToData, strokeAsPath } from "../core/data.ts";
import { exportBox } from "../core/drawn-bounds.ts";
import {
  type GroupFilters,
  type GroupMotions,
  given,
  grouped,
  groupsOfCopies,
  onlyOfGroups,
  shapeIdsOf,
  ungrouped,
} from "../core/groups.ts";
import {
  editScene,
  newShapeId,
  type Patch,
  PathData,
  type PathShape,
  type Scene,
  type Shape,
  type ShapeFilter,
  type ShapeId,
  type ShapeImage,
  type ShapeMotion,
  type ShapeText,
  type Style,
  sortedShapes,
  topShape,
  topZ,
  tryApplyPatch,
  ValidationError,
  zBetween,
} from "../core/index.ts";
import {
  fromDOMMatrix2DInit,
  IDENTITY,
  isIdentity,
  type Matrix,
  multiply,
} from "../core/matrix.ts";
import { asSeen, unseenIds } from "../core/morph-pairs.ts";
import { parsePathData } from "../core/parse.ts";
import { passPathBox, readPath, setPathBox } from "../core/path-box.ts";
import { setShownArea } from "../core/placing-area.ts";
import { sameValues, withChanges } from "../core/shape-changes.ts";
import type { SceneStore } from "../core/store.ts";
import { isInfinite, isObj, validateShape } from "../core/validate.ts";
import type {
  CanvasChange,
  CanvasView,
  Drawing,
  DrawingChange,
  DrawingData,
  DrawOptions,
  PathStyle,
  ShapeChanges,
  ShapeData,
  ShapeDraft,
  ShapeSelection,
  ShapeUpdate,
  ToBlobOptions,
  ToSVGOptions,
} from "../publicInterface.ts";
import { renderToSVG } from "../svg/render-svg.ts";
import type { News, WasmStore } from "../wasm/store.ts";
import { bitmapSize } from "./bitmap-size.ts";
import { createHitTester, type HitTester, touchable } from "./hit.ts";
import { type Inset, internals, type Painter } from "./internals.ts";
import type { Item, Refused } from "./item.ts";
import { hitSurface, storeOfData, storeOfSheet } from "./new-store.ts";
import { curveBounds } from "./shape-d.ts";
import { shapeDataOf, shapeFromData } from "./shape-data.ts";
import { ShapePaths } from "./shape-paths.ts";
import {
  type DrawFrame,
  type LiveShapes,
  MAX_COLOR_LENGTH,
  type Tool,
  type ToolEnv,
  toolFunction,
} from "./tool.ts";
import {
  contentBox,
  contentSize,
  type Drag,
  type PointerSample,
  toScenePoint,
  trackPointer,
  type View,
} from "./track.ts";
import { scrollOnDrawing, type ViewRange, viewRange } from "./view-range.ts";
import type { ZoomGesturesFunction, ZoomGesturesParts } from "./zoom.ts";

export type {
  CanvasChange,
  CanvasView,
  Drawing,
  DrawingChange,
  DrawingData,
  DrawOptions,
  PathStyle,
  ShapeChanges,
  ShapeData,
  ShapeDraft,
  ShapeSelection,
  ShapeUpdate,
  ToBlobOptions,
  ToSVGOptions,
};

const DEFAULT_MAX_ZOOM = 8;

/** What `attachDrawingToStore` takes besides the store. */
export type AttachDrawingToStoreOptions = Pick<
  DrawOptions,
  | "tool"
  | "color"
  | "fill"
  | "lineWidth"
  | "zoom"
  | "maxZoom"
  | "fit"
  | "maxPixelRatio"
  | "panMargin"
  | "beforeDraw"
  | "afterDraw"
>;

type Fit = CanvasView["fit"];

/** What a store may have besides `SceneStore` (`createSceneStore` and a store built on it do). */
interface UndoMembers {
  undo?(): void;
  redo?(): void;
  canUndo?: boolean;
  canRedo?: boolean;
}

function hasUndo(store: SceneStore): store is SceneStore & UndoMembers {
  return "undo" in store || "redo" in store;
}

function cloneStyle(style: Style): Style {
  if (!isObj(style)) return style;
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(style)) {
    if (value !== undefined) copy[key] = Array.isArray(value) ? [...value] : value;
  }
  return copy as Style;
}

const attachedCanvases = new WeakSet<HTMLCanvasElement>();

function checkColor(color: unknown, member = "drawing.color"): string {
  if (typeof color !== "string") {
    throw new TypeError(`${member}: pass a CSS color as a string`);
  }
  if (color.length > MAX_COLOR_LENGTH) {
    throw new RangeError(`${member}: pass a string of at most ${MAX_COLOR_LENGTH} characters`);
  }
  return color;
}

function checkFill(fill: unknown, member = "drawing.fill"): string | null {
  return fill === null ? null : checkColor(fill, member);
}

function checkNumber(
  member: string,
  value: unknown,
  range: string,
  isInRange: (n: number) => boolean,
): number {
  if (typeof value !== "number") {
    throw new TypeError(`${member}: pass a number`);
  }
  if (!(Number.isFinite(value) && isInRange(value))) {
    throw new RangeError(`${member}: pass ${range}`);
  }
  return value;
}

const checkFinite = (member: string, value: unknown): number =>
  checkNumber(member, value, "a finite number", () => true);

const checkPositive = (member: string, value: unknown): number =>
  checkNumber(member, value, "a finite number greater than 0", (n) => n > 0);

function checkFit(member: string, fit: unknown): Fit {
  if (fit === "contain" || fit === "width") return fit;
  if (typeof fit === "object" && fit !== null && "width" in fit) {
    return Object.freeze({ width: checkPositive(`${member}.width`, fit.width) });
  }
  throw new TypeError(`${member}: pass "contain", "width" or { width }`);
}

function checkPoint(member: string, point: unknown): { x: number; y: number } {
  if (typeof point !== "object" || point === null) {
    throw new TypeError(`${member}: pass an object with x and y`);
  }
  const { x, y } = point as { x?: unknown; y?: unknown };
  return { x: checkFinite(`${member}.x`, x), y: checkFinite(`${member}.y`, y) };
}

export function checkIds(member: string, ids: unknown): readonly string[] {
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) {
    throw new TypeError(`${member}: pass an array of ids (strings)`);
  }
  return ids;
}

/** The path data of `d`: a string, or what a function draws on a `CanvasPath`. */
function pathOf(d: unknown, member: string, path = "d"): { d: string; box: Bounds | null } {
  let data: string;
  if (typeof d === "string") data = d;
  else {
    if (typeof d !== "function") {
      throw new TypeError(
        `${member}: pass SVG path data (a string) or a function that draws on a CanvasPath as d; a Path2D object cannot be passed in`,
      );
    }
    const recorder = new PathData();
    d(recorder);
    data = recorder.toString();
  }
  const { error, box } = readPath(data);
  if (error) {
    const at =
      error.index < data.length
        ? `at character ${error.index + 1} of ${data.length}`
        : "at the end of the path data";
    throw new ValidationError(
      [{ path, code: "invalid_path", offset: error.index, message: error.message }],
      `${member}: ${path}: ${error.message} (${at})`,
    );
  }
  return { d: data, box };
}

/** The 6 numbers of a `transform` of `ShapeProps`: a tuple, or an object with `a` to `f`. */
function matrixOf(transform: unknown, member: string): Matrix {
  let m: number[];
  if (Array.isArray(transform)) {
    if (transform.length !== 6 || !transform.every((n) => typeof n === "number")) {
      throw new TypeError(
        `${member}: pass 6 numbers, or an object with a to f such as a DOMMatrix`,
      );
    }
    m = [...transform];
  } else if (typeof transform === "object" && transform !== null) {
    m = [...fromDOMMatrix2DInit(transform as DOMMatrix2DInit)];
    if (!m.every((n) => typeof n === "number")) {
      throw new TypeError(`${member}: pass numbers as a to f`);
    }
  } else {
    throw new TypeError(`${member}: pass 6 numbers, or an object with a to f such as a DOMMatrix`);
  }
  if (!m.every(Number.isFinite)) {
    throw new RangeError(`${member}: pass finite numbers`);
  }
  return m as unknown as Matrix;
}

function checkFlag(member: string, value: unknown): boolean | undefined {
  if (value !== undefined && typeof value !== "boolean") {
    throw new TypeError(`${member}: pass true or false`);
  }
  return value;
}

function sameProps<T extends Style | ShapeText | ShapeImage | ShapeMotion>(a?: T, b?: T): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys({ ...a, ...b }) as (keyof T)[];
  return keys.every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
}

function textOf(value: unknown, member: string): ShapeText {
  if (!isObj(value)) throw new TypeError(`${member}.text: pass an object: { value, size, family }`);
  return { ...value } as unknown as ShapeText;
}

function imageOf(value: unknown, member: string): ShapeImage {
  if (!isObj(value)) {
    throw new TypeError(`${member}.image: pass an object: { src, width, height }`);
  }
  return { ...value } as unknown as ShapeImage;
}

function motionOf(value: unknown, member: string): ShapeMotion {
  if (!isObj(value)) {
    throw new TypeError(`${member}.motion: pass an object, such as { type, duration }, or null`);
  }
  if (typeof value.d === "string") pathOf(value.d, member, "motion.d");
  return { ...value } as unknown as ShapeMotion;
}

function filtersOf(value: unknown, member: string): readonly ShapeFilter[] | undefined {
  if (!Array.isArray(value)) {
    throw new TypeError(`${member}.filter: pass an array, such as [{ type: "glitch" }], or null`);
  }
  return value.length
    ? value.map((one: unknown) => (isObj(one) ? { ...one } : one) as ShapeFilter)
    : undefined;
}

function groupMotionsOf(value: unknown, member: string): GroupMotions {
  if (!isObj(value)) {
    throw new TypeError(`${member}.groupMotions: pass an object, such as { [group]: motion }`);
  }
  return { ...value } as GroupMotions;
}

function groupFiltersOf(value: unknown, member: string): GroupFilters {
  if (!isObj(value)) {
    throw new TypeError(`${member}.groupFilters: pass an object, such as { [group]: [filter] }`);
  }
  return { ...value } as GroupFilters;
}

function sameShape(a: PathShape, b: Shape): boolean {
  return (
    b.type === "path" &&
    a.d === b.d &&
    sameProps(a.text, b.text) &&
    sameProps(a.image, b.image) &&
    sameProps(a.motion, b.motion) &&
    sameValues(a.groupMotions, b.groupMotions) &&
    sameValues(a.filter, b.filter) &&
    sameValues(a.groupFilters, b.groupFilters) &&
    JSON.stringify(a.groups) === JSON.stringify(b.groups) &&
    a.z === b.z &&
    !a.hidden === !b.hidden &&
    !a.locked === !b.locked &&
    (a.transform ?? IDENTITY).every((n, i) => n === (b.transform ?? IDENTITY)[i]) &&
    sameProps(a.style, b.style)
  );
}

/** Makes ids that no shape and no group of `scene()` has, and that it has not made before. */
const groupIdsIn = ({ shapes }: Scene): Set<string> =>
  new Set(Object.values(shapes).flatMap((shape) => shape.groups ?? []));

function idsNotIn(scene: () => Scene, groupIds: ReadonlySet<string>): () => string {
  const made = new Set<string>();
  return () => {
    let id: string;
    do id = newShapeId();
    while (made.has(id) || groupIds.has(id) || Object.hasOwn(scene().shapes, id));
    made.add(id);
    return id;
  };
}

/** The boxes of the paths of items, which were read to check them */
const boxOfItem = new WeakMap<Item, Bounds | null>();

/** Checks a shape that `drawing.update` takes, as far as that needs no drawing. */
function itemOf(shape: ShapeUpdate | ShapeDraft, member: string): Item {
  if (typeof shape !== "object" || shape === null) {
    throw new TypeError(`${member}: pass an object`);
  }
  const given = shape as Partial<ShapeUpdate>;
  const { id, z, style, motion, filter } = given;
  if (id !== undefined && typeof id !== "string") {
    throw new TypeError(`${member}: pass the id of the shape as a string, or no id`);
  }
  const path = given.d === undefined ? undefined : pathOf(given.d, member);
  if (given.transform !== undefined && given.transformBy !== undefined) {
    throw new TypeError(`${member}: pass transform or transformBy, not both`);
  }
  if (style !== undefined && !isObj(style)) {
    throw new TypeError(`${member}.style: pass an object`);
  }
  const beside = z as { above?: unknown; below?: unknown } | undefined;
  if (
    z !== undefined &&
    typeof z !== "string" &&
    !(isObj(z) && typeof ("above" in z ? beside?.above : beside?.below) === "string")
  ) {
    throw new TypeError(`${member}.z: pass a z string, { above: id } or { below: id }`);
  }
  const checked = <K extends keyof ShapeUpdate & keyof Item>(
    key: K,
    check: (value: unknown, member: string) => Item[K],
    name = member,
  ): Pick<Item, K> | undefined =>
    given[key] === undefined ? undefined : ({ [key]: check(given[key], name) } as Pick<Item, K>);
  const flag = (key: "hidden" | "locked") =>
    checked(key, (value) => checkFlag(`${member}.${key}`, value) as boolean);
  const item: Item = {
    ...(id !== undefined && { id }),
    ...(path && { d: path.d }),
    ...flag("hidden"),
    ...flag("locked"),
    ...checked("transform", matrixOf, `${member}.transform`),
    ...checked("transformBy", matrixOf, `${member}.transformBy`),
    // `undefined` in it takes the property away, so it stays
    ...(style && { style: { ...style } as Style }),
    ...checked("text", textOf),
    ...checked("image", imageOf),
    ...checked("motion", () => (motion === null ? null : motionOf(motion, member))),
    ...checked("filter", () => (filter === null ? null : (filtersOf(filter, member) ?? null))),
    ...checked("groups", (ids) => [...checkIds(`${member}.groups`, ids)]),
    ...checked("groupMotions", groupMotionsOf),
    ...checked("groupFilters", groupFiltersOf),
    ...(z !== undefined && { z: isObj(z) && "above" in z ? { above: z.above } : z }),
  };
  if (path) boxOfItem.set(item, path.box);
  return item;
}

function errorOf({ fault, name, issues = [] }: Refused, id: string | undefined, member: string) {
  if (fault === "target") {
    return new RangeError(`${member}.z: no shape in the drawing has the id "${name}"`);
  }
  if (fault === "invalid") {
    const error = new ValidationError(issues);
    error.message = `${member}: ${error.message}`;
    return error;
  }
  return new TypeError(
    fault === "group"
      ? `${member}.${name}: "${id}" is a group, which takes transformBy, style, hidden, locked, motion and filter; transformBy moves and resizes it`
      : id === undefined
        ? `${member}: a shape without an id is a new shape and needs d`
        : `${member}: no shape or group has the id "${id}", so it is a new shape and needs d`,
  );
}

/** What `drawing.update` does not take for the id of a group. */
const NOT_OF_A_GROUP = [
  "d",
  "transform",
  "z",
  "groups",
  "text",
  "image",
  "groupMotions",
  "groupFilters",
] as const;

/** `count` z values in order, all different, for when shapes share the z a shape has to go between. */
function zInOrder(count: number): string[] {
  const width = count.toString(36).length;
  return Array.from({ length: count }, (_, i) => `${i.toString(36).padStart(width, "0")}V`);
}

function boundsOf(shapes: readonly ShapeData[]): DOMRectReadOnly | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const data of shapes) {
    const box = curveBounds(shapeFromData(data));
    if (!box) continue;
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.width);
    maxY = Math.max(maxY, box.y + box.height);
  }
  return minX <= maxX && minY <= maxY
    ? new DOMRectReadOnly(minX, minY, maxX - minX, maxY - minY)
    : null;
}

const NOTHING_SELECTED: ShapeSelection = Object.freeze({
  ids: Object.freeze([]),
  shapes: Object.freeze([]),
  bounds: null,
});

function selectionOf(shapes: readonly ShapeData[]): ShapeSelection {
  if (shapes.length === 0) return NOTHING_SELECTED;
  let bounds: DOMRectReadOnly | null | undefined;
  return Object.freeze({
    ids: Object.freeze(shapes.map((shape) => shape.id)),
    shapes: Object.freeze([...shapes]),
    get bounds() {
      if (bounds === undefined) bounds = boundsOf(shapes);
      return bounds;
    },
  });
}

// checkedShape (internals.ts) makes the same check for path2draw/room: change both together
function shapeToWrite(id: ShapeId, value: unknown): PathShape | undefined {
  let shape: PathShape;
  try {
    shape = { type: "path", ...(structuredClone(value) as object) } as PathShape;
  } catch {
    return undefined;
  }
  return validateShape(shape).ok &&
    shape.type === "path" &&
    shape.id === id &&
    !parsePathData(shape.d).error &&
    !(shape.motion?.type === "morph" && parsePathData(shape.motion.d ?? "").error)
    ? shape
    : undefined;
}

function createStore(options: DrawOptions): SceneStore {
  const { data, background, historyLimit } = options;
  const limit = historyLimit === undefined ? {} : { historyLimit };
  if (data !== undefined) return storeOfData(data, limit);
  if ((options.width === undefined) !== (options.height === undefined)) {
    throw new RangeError("draw: pass both width and height, or neither");
  }
  const side = (name: "width" | "height"): number => {
    const value = options[name];
    return value === undefined ? Number.POSITIVE_INFINITY : checkPositive(`draw: ${name}`, value);
  };
  const width = side("width");
  const height = side("height");
  if (background !== undefined) checkColor(background, "draw: background");
  return storeOfSheet(
    { width, height, ...(background === undefined ? {} : { background }) },
    limit,
  );
}

/** How far the shown height may be from the height the drawing's aspect ratio gives before `draw` warns: whole-pixel rounding, or this fraction */
const ASPECT_SLACK_PX = 2;
const ASPECT_SLACK = 0.02;

export function draw(canvas: HTMLCanvasElement, options: DrawOptions = {}): Drawing {
  return attachDrawingToStore(canvas, createStore(options), options);
}

/**
 * Like `draw`, but draws a store you own (for example, one that syncs with a server) instead of a blank drawing.
 * `SceneStore` is not a stable interface yet; it will change.
 * If the store has `undo`, `redo`, `canUndo` and `canRedo`, the drawing passes them on.
 * If it does not, `undo()` and `redo()` do nothing, and `canUndo` and `canRedo` are always `false`.
 */
export function attachDrawingToStore(
  canvas: HTMLCanvasElement,
  store: SceneStore,
  options: AttachDrawingToStoreOptions = {},
): Drawing {
  if (attachedCanvases.has(canvas)) {
    throw new Error("draw: canvas already has an active drawing; call destroy() first");
  }
  const { color = "#000", fill = null, lineWidth = 2 } = options;
  const pen = {
    color: checkColor(color),
    fill: checkFill(fill, "draw: fill"),
    lineWidth: checkPositive("drawing.lineWidth", lineWidth),
  };
  const maxPixelRatio =
    options.maxPixelRatio === undefined
      ? 3
      : checkPositive("draw: maxPixelRatio", options.maxPixelRatio);
  const gestureMax = options.zoom
    ? (options.zoom as unknown as ZoomGesturesFunction).max
    : undefined;
  const maxZoom =
    options.maxZoom === undefined
      ? Math.max(DEFAULT_MAX_ZOOM, gestureMax ?? DEFAULT_MAX_ZOOM)
      : checkNumber(
          "draw: maxZoom",
          options.maxZoom,
          "a finite number of at least 1",
          (n) => n >= 1,
        );
  const panMargin =
    options.panMargin === undefined
      ? undefined
      : checkNumber(
          "draw: panMargin",
          options.panMargin,
          "a number from 0 to 1",
          (n) => n <= 1 && n >= 0,
        );
  const { inModule } = store as Partial<WasmStore>;
  const sheet = () => inModule?.sheet ?? store.getScene();
  const infinite = isInfinite(sheet());
  /** Throws for an option that needs a sheet, on an infinite canvas. */
  const needsASheet = (what: string): void => {
    if (infinite) throw new RangeError(`${what} needs width and height`);
  };
  if (panMargin !== undefined) needsASheet("draw: panMargin");
  /** `fit`, but "contain" and "width" need a sheet. */
  const fitFor = (member: string, value: unknown): Fit => {
    const checked = checkFit(member, value);
    if (typeof checked === "string") needsASheet(`${member}: "${checked}"`);
    return checked;
  };
  const givenFit = options.fit === undefined ? undefined : fitFor("draw: fit", options.fit);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("draw: cannot get a 2d context");

  const cache = new ShapePaths();
  const layers = new StillLayers();
  const paintLayersAnew = (): void => {
    layers.clear();
    inModule?.painter.clear();
    schedule();
  };
  const images = createImageStore(paintLayersAnew);
  let frozen: ReadonlySet<ShapeId> = new Set();
  const held = (shape: Shape): boolean => frozen.has(shape.id);
  const canTouch = (shape: Shape): boolean => touchable(shape) && !held(shape);
  let live: LiveShapes | null = null;
  const liveNow = (): LiveShapes | null => (tool && toolFunction(tool).atRest ? null : live);
  const seen = (shape: Shape): Shape | undefined =>
    unseenIds(store.getScene().shapes, selectedIds).has(shape.id)
      ? undefined
      : ((inModule ? null : liveNow())?.seen(shape) ?? shape);
  const tester = createHitTester(inModule?.isHit ?? hitSurface("draw"), {
    cache,
    touchable: canTouch,
    seen,
  });
  inModule?.follow(() => liveNow()?.moments() ?? []);
  const hit: HitTester = inModule
    ? {
        ...tester,
        pick: (_scene, x, y, tolerance = 0) => inModule.pick(x, y, tolerance, selectedIds),
      }
    : tester;
  let tool: Tool | null = options.tool ?? null;
  let draft: { readonly patches: readonly Patch[] } | null = null;
  let goingAlong: readonly ShapeId[] = [];
  let dragDraft: readonly Patch[] | "shown" = [];
  let heldDraft: readonly Patch[] = [];
  const toolEnders = new Set<() => void>();
  const endTool = (): void => {
    const enders = [...toolEnders];
    toolEnders.clear();
    for (const end of enders) end();
  };
  const previewId = newShapeId();
  let dragBase: Scene | null = null;
  // A tool may write more than once while it ends (the pen writes its curves, then the step
  // commits): `onChange` waits for the end, so that a drag makes one call
  let ending = false;

  const shapeWithId = (id: ShapeId | null, { shapes } = store.getScene()): Shape | undefined =>
    id !== null && Object.hasOwn(shapes, id) ? shapes[id] : undefined;

  const topZNow = (): string => inModule?.topZ() ?? topZ(store.getScene());

  /** The scene without the shapes a drag in progress has added (the line the pen is drawing). */
  let settledMemo: { scene: Scene; base: Scene; value: Scene } | null = null;
  const settled = (): Scene => {
    const scene = store.getScene();
    if (inModule) {
      const added = tracker.active ? inModule.addedByPress() : [];
      if (!added.length) return scene;
      if (settledMemo?.scene === scene) return settledMemo.value;
      const shapes = { ...scene.shapes };
      for (const id of added) delete shapes[id];
      settledMemo = { scene, base: scene, value: { ...scene, shapes } };
      return settledMemo.value;
    }
    if (!dragBase) return scene;
    const base = dragBase;
    if (settledMemo?.scene === scene && settledMemo.base === base) return settledMemo.value;
    const shapes = Object.fromEntries(
      Object.entries(scene.shapes).filter(([id]) => shapeWithId(id, base)),
    );
    const value = { ...scene, shapes };
    settledMemo = { scene, base, value };
    return value;
  };

  let shapesMemo: {
    scene: Scene;
    list: readonly ShapeData[];
    byId: Map<string, ShapeData>;
  } | null = null;
  const currentShapes = (): NonNullable<typeof shapesMemo> => {
    const scene = settled();
    if (shapesMemo?.scene === scene) return shapesMemo;
    const next = sortedShapes(scene).map((shape) => shapeDataOf(shape));
    const before = shapesMemo?.list;
    const same = before && next.length === before.length && next.every((s, i) => s === before[i]);
    const list = same ? before : Object.freeze(next);
    shapesMemo = {
      scene,
      list,
      byId: same && shapesMemo ? shapesMemo.byId : new Map(list.map((s) => [s.id, s])),
    };
    return shapesMemo;
  };

  let selectedIds: readonly ShapeId[] = [];
  let selectionMemo: ShapeSelection = NOTHING_SELECTED;
  const currentSelection = (): ShapeSelection => {
    if (selectedIds.length === 0) {
      selectionMemo = NOTHING_SELECTED;
      return selectionMemo;
    }
    const { list, byId } = currentShapes();
    const shapes =
      selectedIds.length < 2
        ? selectedIds.flatMap((id) => byId.get(id) ?? [])
        : list.filter((shape) => selectedIds.includes(shape.id));
    const before = selectionMemo.shapes;
    if (shapes.length === before.length && shapes.every((s, i) => s === before[i])) {
      return selectionMemo;
    }
    selectionMemo = selectionOf(shapes);
    return selectionMemo;
  };
  /** Keeps the ids of the shapes that can be selected. */
  const setSelectedIds = (ids: Iterable<ShapeId>): void => {
    const scene = store.getScene();
    selectedIds = [...new Set(ids)].filter((id) => touchableIn(scene, id));
  };
  const pruneSelection = (): void => {
    if (selectedIds.length === 0) return;
    const scene = store.getScene();
    if (selectedIds.every((id) => touchableIn(scene, id))) return;
    selectedIds = selectedIds.filter((id) => touchableIn(scene, id));
  };
  const touchableIn = (scene: Scene, id: ShapeId): boolean => {
    const shape = shapeWithId(id, scene);
    return !!shape && canTouch(shape);
  };

  const listeners = new Set<(change: DrawingChange) => void>();
  let publishedShapes = inModule ? new Map<ShapeId, ShapeData>() : currentShapes().byId;
  let publishedSelection = currentSelection();
  let viewChangedWhileEnding = false;
  let liveSeen: Map<ShapeId, ShapeData> | null = null;
  const differences = (before: Map<ShapeId, ShapeData>, after: Map<ShapeId, ShapeData>) => {
    const shapes: Record<string, ShapeData | null> = {};
    if (before === after) return shapes;
    for (const shape of after.values()) {
      if (before.get(shape.id) !== shape) shapes[shape.id] = shape;
    }
    for (const id of before.keys()) {
      if (!after.has(id)) shapes[id] = null;
    }
    return shapes;
  };
  const told = ({ gone, made }: News, isLive = false): Record<string, ShapeData | null> =>
    Object.fromEntries([
      ...gone.map((id) => [id, null]),
      ...made.map((shape) => [shape.id, shapeDataOf(shape, isLive)]),
    ]);
  /** Calls the listeners of `onChange` with what changed since the last call. */
  const notify = (viewChanged = false, inFrame = false): void => {
    if (destroyed) return;
    if (ending) {
      viewChangedWhileEnding ||= viewChanged;
      return;
    }
    let shapes: Record<string, ShapeData | null> = {};
    if (inModule) {
      if (inFrame) shapes = told(inModule.newsOfPress(previewId), true);
      else if (!tracker.active) shapes = told(inModule.news());
    } else if (inFrame) {
      const shown = Object.values(shownScene().shapes).filter((shape) => shape.id !== previewId);
      const byId = new Map(shown.map((shape) => [shape.id, shapeDataOf(shape, true)]));
      shapes = differences(liveSeen ?? publishedShapes, byId);
      liveSeen = byId;
    } else if (!tracker.active) {
      const { byId } = currentShapes();
      shapes = differences(publishedShapes, byId);
      if (liveSeen) {
        for (const id of Object.keys(differences(publishedShapes, liveSeen))) {
          shapes[id] ??= byId.get(id) ?? null;
        }
        liveSeen = null;
      }
      publishedShapes = byId;
    }
    const selection = currentSelection();
    const selectionChanged = selection !== publishedSelection;
    publishedSelection = selection;
    if (Object.keys(shapes).length === 0 && !selectionChanged && !viewChanged) return;
    callAll(listeners, shapes, selectionChanged, viewChanged);
  };
  const callAll = (
    to: Set<(change: DrawingChange) => void>,
    shapes: Record<string, ShapeData | null>,
    selection: boolean,
    view: boolean,
  ): void => {
    const change: DrawingChange = Object.freeze({ shapes: Object.freeze(shapes), selection, view });
    const live = tracker.active && Object.keys(shapes).length > 0;
    for (const listener of [...to]) {
      if (!to.has(listener) || (live && !tracker.active)) continue;
      try {
        listener(change);
      } catch (error) {
        reportError(error);
      }
    }
  };
  const writeListeners = new Set<(change: DrawingChange) => void>();
  const painters = new Set<Painter>();
  let drawFrame: DrawFrame | null = null;
  const freezeListeners = new Set<(change: DrawingChange) => void>();
  const listenerOf =
    (to: Set<(change: DrawingChange) => void>) =>
    (listener: (change: DrawingChange) => void): (() => void) => {
      if (destroyed) return () => {};
      const own = (change: DrawingChange): void => listener(change);
      to.add(own);
      return () => {
        to.delete(own);
      };
    };
  const publishOnlyWritten = (ids: readonly ShapeId[], selectionChanged: boolean): void => {
    if (inModule) {
      const shapes = told(inModule.newsOf(ids));
      if (selectionChanged) publishedSelection = currentSelection();
      if (Object.keys(shapes).length || selectionChanged) {
        callAll(writeListeners, shapes, selectionChanged, false);
      }
      return;
    }
    const { byId } = currentShapes();
    const published = new Map(publishedShapes);
    const shapes: Record<string, ShapeData | null> = {};
    let shapesChanged = false;
    for (const id of ids) {
      const shape = byId.get(id);
      if (published.get(id) === shape) continue;
      shapes[id] = shape ?? null;
      shapesChanged = true;
      if (shape) liveSeen?.set(id, shape);
      else liveSeen?.delete(id);
      if (shape) published.set(id, shape);
      else published.delete(id);
    }
    publishedShapes = published;
    if (selectionChanged) publishedSelection = currentSelection();
    if (shapesChanged || selectionChanged) callAll(writeListeners, shapes, selectionChanged, false);
  };

  /** Writes patches as one undo step of their own, also while a tool is pressed. */
  const writeAsItsOwnStep = (patches: readonly Patch[]): void => {
    if (dragBase) {
      const edit = editScene(dragBase);
      for (const patch of patches) edit.apply(patch);
      dragBase = edit.done();
    }
    if (store.applyAsOwnStep) store.applyAsOwnStep(patches);
    else store.apply(patches);
  };

  let frame = 0;
  let destroyed = false;
  // An infinite canvas starts with the top left of what is drawn (the origin when nothing is) at
  // the top left of the canvas, or `startInset` CSS pixels from it
  const start = infinite
    ? (inModule?.painter.area() ?? exportBox(store.getScene()))
    : { x: 0, y: 0 };
  let startInset: Inset = { x: 0, y: 0 };
  let zoomed: View = { zoom: 1, x: start.x, y: start.y };
  let viewNotMovedYet = true;
  const minZoom = infinite ? 0.1 : 1;
  /** Without a fit, zoom 1 of an infinite canvas shows one drawing unit per CSS pixel, also when the canvas is resized */
  let fitFollowsTheCanvas = infinite && givenFit === undefined;
  const canvasFit = (): Fit =>
    Object.freeze({ width: contentSize(canvas).width || canvas.width || 1 });
  let fit: Fit = givenFit ?? (infinite ? canvasFit() : "contain");
  let gestures: ZoomGesturesParts | null = null;
  const baseWidth = (width: number): number | undefined =>
    fit === "contain" ? undefined : fit === "width" ? width : fit.width;
  const viewWithFit = (): View =>
    fit === "contain" ? zoomed : { ...zoomed, baseWidth: baseWidth(sheet().width) };
  const unitsPerPixel = (): { x: number; y: number } => {
    const { width, height } = contentBox(canvas);
    const scene = sheet();
    const base = baseWidth(scene.width);
    const x = (base ?? scene.width) / (width * zoomed.zoom);
    return { x, y: base === undefined ? scene.height / (height * zoomed.zoom) : x };
  };
  const shown = (zoom = zoomed.zoom): { width: number; height: number } => {
    const scene = sheet();
    const base = baseWidth(scene.width);
    const width = (base ?? scene.width) / zoom;
    if (base === undefined) return { width, height: scene.height / zoom };
    const box = contentBox(canvas);
    return {
      width,
      height: box.width > 0 ? (width * box.height) / box.width : infinite ? 0 : scene.height / zoom,
    };
  };
  const scrollable = (): boolean => {
    if (infinite || zoomed.zoom > 1) return true;
    const scene = sheet();
    const area = shown();
    return area.width < scene.width || area.height < scene.height;
  };
  const wheelScrollsTheDrawing = (dx: number, dy: number): boolean => {
    if (!scrollable()) return false;
    const { zoom, x, y } = zoomed;
    const units = unitsPerPixel();
    if (units.x > 0 && units.y > 0) setView(zoom, x + dx * units.x, y + dy * units.y, true);
    return true;
  };

  let viewMemo: CanvasView | null = null;
  const currentView = (): CanvasView => {
    if (viewMemo?.fit !== fit || viewMemo.zoom !== zoomed.zoom) {
      viewMemo = Object.freeze({ fit, zoom: zoomed.zoom, maxZoom });
    }
    return viewMemo;
  };

  let shownMemo: { base: Scene; draft: object; scene: Scene } | null = null;
  const shownScene = (): Scene => {
    const base = store.getScene();
    if (!draft) return base;
    if (shownMemo?.base === base && shownMemo.draft === draft) return shownMemo.scene;
    if (inModule) {
      shownMemo = { base, draft, scene: inModule.shown() };
      return shownMemo.scene;
    }
    const edit = editScene(base);
    for (const patch of draft.patches) {
      const hiddenLockedOrFrozenSinceThePress =
        patch.op !== "put" &&
        !touchableIn(edit.scene, patch.id) &&
        !(goingAlong.includes(patch.id) && !frozen.has(patch.id));
      if (hiddenLockedOrFrozenSinceThePress) continue;
      edit.apply(patch);
    }
    const scene = edit.done();
    shownMemo = { base, draft, scene };
    return scene;
  };

  let shownSelectionMemo: {
    scene: Scene;
    committed: ShapeSelection;
    value: ShapeSelection;
  } | null = null;
  const shownSelection = (): ShapeSelection => {
    const committed = currentSelection();
    if (!draft || committed.shapes.length === 0) return committed;
    const scene = shownScene();
    if (shownSelectionMemo?.scene === scene && shownSelectionMemo.committed === committed) {
      return shownSelectionMemo.value;
    }
    const shapes = committed.shapes.map((shape) => {
      const shown = shapeWithId(shape.id, scene);
      return shown ? shapeDataOf(shown) : shape;
    });
    const same = shapes.every((shape, i) => shape === committed.shapes[i]);
    const value = same ? committed : selectionOf(shapes);
    shownSelectionMemo = { scene, committed, value };
    return value;
  };

  /** The shapes a drag or a draft changes on each move: the scene has them as they were in `base` */
  const isLive = (scene: Scene): ((shape: Shape) => boolean) => {
    const base = dragBase ?? store.getScene();
    return scene === base ? () => false : (shape) => shapeWithId(shape.id, base) !== shape;
  };

  const SHARP_AFTER_ZOOM_MS = 150;
  let sharpTimer: ReturnType<typeof setTimeout> | undefined;
  let zoomRests = false;
  /** The scene whose paths and images are kept */
  let keptFor: Scene | null = null;

  const drawNow = (): void => {
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    if (destroyed || canvas.width === 0 || canvas.height === 0) return;
    const scene = sheet();
    const { zoom, x, y } = zoomed;
    const base = baseWidth(scene.width);
    const sx = (canvas.width / (base ?? scene.width)) * zoom;
    const sy = base === undefined ? (canvas.height / scene.height) * zoom : sx;
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const canvasShowsMoreThanTheDrawing = base !== undefined && !infinite;
    const paintPart = (clippedToTheDrawing: boolean, paint: () => void): void => {
      ctx.save();
      try {
        if (clippedToTheDrawing && canvasShowsMoreThanTheDrawing) {
          ctx.beginPath();
          ctx.rect(0, 0, scene.width, scene.height);
          ctx.clip();
        }
        paint();
      } finally {
        ctx.restore();
      }
    };
    const shapesStopAtTheEdge = true;
    const frameAndHandlesCanBeGrabbedBeyondTheEdge = false;
    ctx.save();
    try {
      ctx.setTransform(sx, 0, 0, sy, -x * sx, -y * sy);
      paintPart(shapesStopAtTheEdge, () => {
        const area = { x, y, width: canvas.width / sx, height: canvas.height / sy };
        clearScene(ctx, scene, infinite ? area : undefined);
        if (options.beforeDraw) {
          ctx.save();
          try {
            options.beforeDraw(ctx);
          } finally {
            ctx.restore();
          }
        }
        // The view, and a pixel more on each side for the edge of a line
        const view = {
          x: x - 1 / sx,
          y: y - 1 / sy,
          width: (canvas.width + 2) / sx,
          height: (canvas.height + 2) / sy,
        };
        if (drawFrame) {
          drawFrame(ctx, shownScene, { cache, images, view });
          return;
        }
        const moving = liveNow();
        moving?.begin(shownScene);
        const paintShapes = (): boolean => {
          const scene = shownScene();
          const isChanging = isLive(scene);
          return layers.draw(
            ctx,
            asSeen(scene, selectedIds),
            { cache, images, view },
            moving ? (shape) => moving.moves(shape) || isChanging(shape) : isChanging,
            zoomRests,
            moving?.draw,
          );
        };
        const scaled = inModule
          ? inModule.draw(
              ctx,
              { at: [sx, sy, -x * sx, -y * sy], view, selected: selectedIds, isSharp: zoomRests },
              { cache, images },
              moving?.paint,
            )
          : paintShapes();
        zoomRests = false;
        clearTimeout(sharpTimer);
        if (!scaled) return;
        sharpTimer = setTimeout(() => {
          zoomRests = true;
          schedule();
        }, SHARP_AFTER_ZOOM_MS);
      });
      if (!inModule || !tracker.active) {
        const scene = shownScene();
        if (!inModule || scene !== keptFor) {
          cache.prune((id) => !!shapeWithId(id, scene));
          images.use(scene);
          keptFor = scene;
        }
      }
      paintPart(frameAndHandlesCanBeGrabbedBeyondTheEdge, () => {
        const overlay = tool && !drawFrame && toolFunction(tool).overlay;
        if (overlay) overlay(ctx, shownScene, envSharedByEveryDragAndOverlay);
      });
      if (options.afterDraw) paintPart(shapesStopAtTheEdge, () => options.afterDraw?.(ctx));
      for (const painter of painters) {
        paintPart(shapesStopAtTheEdge, () => painter(ctx, unitsPerPixel().x));
      }
    } finally {
      ctx.restore();
    }
    if (tracker.active && listeners.size > 0) notify(false, true);
  };

  const schedule = (): void => {
    if (frame || destroyed) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      drawNow();
    });
  };

  const showDrafts = (drag: typeof dragDraft, held: readonly Patch[]): void => {
    if (destroyed) return;
    if (held !== heldDraft) inModule?.holdDraft(held);
    if (drag !== "shown") inModule?.setDraft(drag, goingAlong);
    dragDraft = drag;
    heldDraft = held;
    const patches = drag === "shown" ? held : [...held, ...drag];
    draft = patches.length > 0 || drag === "shown" ? { patches } : null;
    schedule();
  };
  const setDraft = (patches: typeof dragDraft, along: readonly ShapeId[] = []): void => {
    goingAlong = along;
    showDrafts(patches, heldDraft);
  };

  const envSharedByEveryDragAndOverlay = {
    store,
    hit,
    touchable: canTouch,
    held,
    select(ids: readonly ShapeId[]): void {
      if (destroyed) return;
      setSelectedIds(ids);
      schedule();
      notify();
    },
    selected: () => (selectedIds.length === 1 ? (selectedIds[0] as ShapeId) : null),
    selection: () => selectedIds,
    topZ: topZNow,
    erase: (radius: number, isPart: boolean) => inModule?.erase(radius, isPart, selectedIds),
    arranger: () => inModule?.arranger(selectedIds),
    motions: inModule?.motions,
    animatedSVG: inModule?.svg,
    frames: (unitsPerCssPx: number) => inModule?.frames(selectedIds, unitsPerCssPx),
    paths: inModule?.paths,
    unitsPerPixel: () => unitsPerPixel().x,
    redraw: schedule,
    color: () => pen.color,
    fill: () => pen.fill,
    lineWidth: () => pen.lineWidth,
    canvas,
    toClient(): Matrix {
      const { left, top } = contentBox(canvas);
      const units = unitsPerPixel();
      return [1 / units.x, 0, 0, 1 / units.y, left - zoomed.x / units.x, top - zoomed.y / units.y];
    },
    holdDraft: (patches: readonly Patch[]): void => showDrafts(dragDraft, patches),
    onToolEnd(end: () => void): () => void {
      const own = (): void => end();
      toolEnders.add(own);
      return () => {
        toolEnders.delete(own);
      };
    },
    playFrames(draw: DrawFrame): () => void {
      if (destroyed) return () => {};
      tracker.cancel();
      endTool();
      showCursor();
      drawFrame = draw;
      drawNow();
      return () => {
        drawFrame = null;
        drawNow();
      };
    },
    showLive(shapes: LiveShapes): () => void {
      if (destroyed) return () => {};
      live = shapes;
      drawNow();
      return () => {
        live = null;
        drawNow();
      };
    },
    seen,
  } satisfies Omit<ToolEnv, "setDraft">;

  let pinned: { width: string; height: string } | null = null;

  /** A canvas without a CSS size is shown at its bitmap size, so a larger bitmap makes it grow. */
  const pin = (width: number, height: number): void => {
    pinned ??= { width: canvas.style.width, height: canvas.style.height };
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  };

  let warnedAspect = false;
  const warnAspect = (scene: Pick<Scene, "width" | "height">): void => {
    if (warnedAspect || fit !== "contain") return;
    const { width: shownWidth, height: shownHeight } = contentSize(canvas);
    if (!(shownWidth > 0 && shownHeight > 0)) return;
    const expected = (shownWidth * scene.height) / scene.width;
    if (Math.abs(shownHeight - expected) <= Math.max(ASPECT_SLACK_PX, expected * ASPECT_SLACK)) {
      return;
    }
    warnedAspect = true;
    console.warn(
      `draw: the canvas is shown at ${shownWidth}x${shownHeight}, but the drawing is ${scene.width}x${scene.height}, so it looks stretched. Give the canvas the same aspect ratio in CSS, for example aspect-ratio: ${scene.width} / ${scene.height}.`,
    );
  };

  const resize = (entries?: readonly ResizeObserverEntry[]): void => {
    if (destroyed) return;
    const { width: shownWidth, height: shownHeight } = contentSize(canvas);
    if (!(shownWidth > 0 && shownHeight > 0)) return;
    const fitBefore = fit;
    if (fitFollowsTheCanvas && typeof fit === "object" && fit.width !== shownWidth) {
      fit = canvasFit();
    }
    const { width, height } = bitmapSize({
      observed: entries?.findLast((entry) => entry.target === canvas),
      clientSize: { width: shownWidth, height: shownHeight },
      pixelRatio: window.devicePixelRatio || 1,
      maxPixelRatio,
      inlineAxisIsVertical: !getComputedStyle(canvas).writingMode.startsWith("horizontal"),
    });
    if (canvas.width !== width || canvas.height !== height) {
      // Setting the size clears the canvas, so draw again at once
      canvas.width = width;
      canvas.height = height;
      const after = contentSize(canvas);
      if (after.width !== shownWidth || after.height !== shownHeight) pin(shownWidth, shownHeight);
      drawNow();
    }
    if (fit !== fitBefore) {
      schedule();
      notify(true);
    }
    placeViewAfterCanvasOrFitChanged();
    warnAspect(sheet());
  };

  /** While `changeCanvas` runs, the view changes without a call of `onChange` each: it makes one at the end */
  let changingCanvas = false;
  let viewMovedWhileChangingCanvas = false;
  const show = (zoom: number, x: number, y: number, force = false): boolean => {
    const same = zoom === zoomed.zoom && x === zoomed.x && y === zoomed.y;
    if (same && !force) return false;
    zoomed = { zoom, x, y };
    schedule();
    if (same) return false;
    if (changingCanvas) viewMovedWhileChangingCanvas = true;
    else notify(true);
    return true;
  };

  const rangesAt = (zoom: number): { x: ViewRange; y: ViewRange } => {
    if (infinite) {
      const anywhere = { lo: Number.NEGATIVE_INFINITY, hi: Number.POSITIVE_INFINITY };
      const cssWidth = startInset.x || startInset.y ? contentBox(canvas).width : 0;
      const units = cssWidth > 0 ? shown(zoom).width / cssWidth : 0;
      return {
        x: { ...anywhere, home: start.x - startInset.x * units },
        y: { ...anywhere, home: start.y - startInset.y * units },
      };
    }
    const { width, height } = sheet();
    const area = shown(zoom);
    return {
      x: viewRange(area.width, width, panMargin),
      y: viewRange(area.height, height, panMargin),
    };
  };

  const within = ({ lo, hi }: ViewRange, at: number): number => Math.max(lo, Math.min(hi, at));

  const setView = (zoom: number, x: number, y: number, onTheDrawing = false): void => {
    if (destroyed) return;
    let next: { x: number; y: number };
    if (onTheDrawing && !infinite) {
      const { width, height } = sheet();
      const area = shown(zoom);
      next = {
        x: scrollOnDrawing(x, zoomed.x, area.width, width, panMargin),
        y: scrollOnDrawing(y, zoomed.y, area.height, height, panMargin),
      };
    } else {
      const range = rangesAt(zoom);
      next = { x: within(range.x, x), y: within(range.y, y) };
    }
    if (show(zoom, next.x, next.y)) viewNotMovedYet = false;
  };

  const placeViewAfterCanvasOrFitChanged = (force = false): void => {
    if (destroyed) return;
    const { zoom, x, y } = zoomed;
    const range = rangesAt(zoom);
    if (viewNotMovedYet) show(zoom, range.x.home, range.y.home, force);
    else show(zoom, within(range.x, x), within(range.y, y), force);
  };

  const changeCanvas = (change: CanvasChange): void => {
    if (destroyed) return;
    const member = "drawing.changeCanvas";
    if (typeof change !== "object" || change === null) {
      throw new TypeError(`${member}: pass an object, such as { zoom: 2 }`);
    }
    const reset = change.reset;
    if (reset !== undefined && typeof reset !== "boolean") {
      throw new TypeError(`${member}: reset: pass true or false`);
    }
    const nextFit = change.fit === undefined ? undefined : fitFor(`${member}: fit`, change.fit);
    const zoom =
      change.zoom === undefined ? undefined : checkFinite(`${member}: zoom`, change.zoom);
    const at = change.at === undefined ? undefined : checkPoint(`${member}: at`, change.at);
    const scrollBy =
      change.scrollBy === undefined
        ? undefined
        : checkPoint(`${member}: scrollBy`, change.scrollBy);

    const fitBefore = fit;
    changingCanvas = true;
    viewMovedWhileChangingCanvas = false;
    try {
      if (reset) {
        viewNotMovedYet = true;
        const range = rangesAt(1);
        show(1, range.x.home, range.y.home);
      }
      if (nextFit !== undefined) fitFollowsTheCanvas = false;
      if (
        nextFit !== undefined &&
        nextFit !== fit &&
        !(typeof nextFit === "object" && typeof fit === "object" && nextFit.width === fit.width)
      ) {
        fit = nextFit;
        placeViewAfterCanvasOrFitChanged(true);
        warnAspect(sheet());
      }
      if (zoom !== undefined) {
        const area = shown();
        const point = at ?? { x: zoomed.x + area.width / 2, y: zoomed.y + area.height / 2 };
        const next = Math.min(maxZoom, Math.max(minZoom, zoom));
        setView(
          next,
          point.x - ((point.x - zoomed.x) * zoomed.zoom) / next,
          point.y - ((point.y - zoomed.y) * zoomed.zoom) / next,
        );
      }
      if (scrollBy) {
        const units = unitsPerPixel();
        if (units.x > 0 && units.y > 0) {
          setView(zoomed.zoom, zoomed.x + scrollBy.x * units.x, zoomed.y + scrollBy.y * units.y);
        }
      }
    } finally {
      changingCanvas = false;
    }
    if (viewMovedWhileChangingCanvas || fit !== fitBefore) notify(true);
  };

  const getByIds = (ids: readonly string[]): ShapeData[] => {
    checkIds("drawing.getByIds", ids);
    const { byId } = currentShapes();
    return shapeIds(ids).flatMap((id) => byId.get(id) ?? []);
  };

  /** `update` and the like need no patches then: the module writes at once. Not for a store around it that writes in another way */
  const writesInModule = !!inModule && store.applyAsOwnStep === inModule.applyAsOwnStep;

  const patchesOf = (
    shapes: readonly (ShapeUpdate | ShapeDraft)[],
    writes = false,
  ): { ids: readonly string[]; patches: readonly Patch[] } => {
    if (!Array.isArray(shapes)) {
      throw new TypeError("drawing.update: pass an array of shapes");
    }
    const memberAt = (i: number): string => `drawing.update: shapes[${i}]`;
    const items = shapes.map((shape, i) => itemOf(shape, memberAt(i)));
    if (inModule) {
      const done = inModule.update(items, writes);
      if ("fault" in done) throw errorOf(done, items[done.at]?.id, memberAt(done.at));
      return done;
    }
    const work = editScene(store.getScene());
    // Ids that were of a group at some point of the edit: one that is not here is of none
    const groupIds = groupIdsIn(work.scene);
    const newId = idsNotIn(() => work.scene, groupIds);
    let top: Shape | undefined;
    const zAboveAll = (): string => {
      if (!top || shapeWithId(top.id, work.scene) !== top) top = topShape(work.scene);
      return zBetween(top?.z ?? null, null);
    };
    const patches: Patch[] = [];
    const write = (patch: Patch, member: string): void => {
      const issues = work.apply(patch);
      if (issues) {
        throw errorOf({ at: 0, fault: "invalid", issues }, undefined, member);
      }
      if (patch.op === "put") {
        for (const id of patch.shape.groups ?? []) groupIds.add(id);
        if (top && patch.shape.z >= top.z) top = patch.shape;
      } else top = undefined;
      patches.push(patch);
    };
    const writeGroup = (item: Item, id: string, member: string): boolean => {
      if (!groupIds.has(id)) return false;
      const shapes = Object.values(work.scene.shapes).filter((shape) => shape.groups?.includes(id));
      const wrong = shapes.length && NOT_OF_A_GROUP.find((name) => item[name] !== undefined);
      if (wrong) {
        throw errorOf({ at: 0, fault: "group", name: wrong }, id, member);
      }
      const { motion, filter, ...rest } = item;
      const withOwn = <T>(all: Readonly<Record<string, T>> = {}, own: T | null | undefined) => {
        const others = onlyOfGroups(all, (group) => group !== id);
        return own ? { ...others, [id]: own } : others;
      };
      for (const shape of shapes) {
        const { groupMotions, groupFilters } = shape as PathShape;
        writeItem({ ...rest, id: shape.id }, member, {
          groupMotions: motion === undefined ? groupMotions : withOwn(groupMotions, motion),
          groupFilters: filter === undefined ? groupFilters : withOwn(groupFilters, filter),
        });
      }
      return shapes.length > 0;
    };
    const writeItem = (
      item: Item,
      member: string,
      inTheGroup?: Pick<PathShape, "groupMotions" | "groupFilters">,
    ): string => {
      const id = item.id ?? newId();
      const found = shapeWithId(id, work.scene);
      if (item.id !== undefined && !found && writeGroup(item, id, member)) return id;
      const old = found && (found.type === "stroke" ? strokeAsPath(found) : found);
      const { transformBy: by } = item;
      if (!old && item.d === undefined) throw errorOf({ at: 0, fault: "path" }, item.id, member);
      const style = cloneStyle({ ...old?.style, ...item.style } as Style);
      const text = item.text ?? old?.text;
      const image = item.image ?? old?.image;
      const motion = item.motion === undefined ? old?.motion : item.motion;
      const filter = item.filter === undefined ? old?.filter : item.filter;
      const groups = item.groups ?? old?.groups;
      const ofItsGroups = <T>(all: Readonly<Record<string, T>> | undefined) =>
        item.groups && all && Object.keys(all).length > 0
          ? onlyOfGroups(all, (group) => !!groups?.includes(group))
          : all;
      const groupMotions = ofItsGroups(item.groupMotions ?? (inTheGroup ?? old)?.groupMotions);
      const groupFilters = ofItsGroups(item.groupFilters ?? (inTheGroup ?? old)?.groupFilters);

      let z: string | undefined;
      const place = item.z;
      if (typeof place === "string") z = place;
      else if (place !== undefined) {
        const above = "above" in place;
        const target = above ? place.above : place.below;
        if (target === id && old) z = old.z;
        else {
          const sorted = sortedShapes(work.scene);
          const others = sorted.filter((shape) => shape.id !== id);
          const k = others.findIndex((shape) => shape.id === target);
          if (k < 0) {
            throw errorOf({ at: 0, fault: "target", name: target }, id, member);
          }
          const at = above ? k + 1 : k;
          // already just above (or below) the target: it keeps its z, and nothing changes
          if (old && sorted.findIndex((shape) => shape.id === id) === at) z = old.z;
          else {
            const lower = others[at - 1]?.z ?? null;
            const upper = others[at]?.z ?? null;
            if (lower !== null && lower === upper) {
              const numbers = zInOrder(others.length + 1);
              const renumbered = others.toSpliced(at, 0, { id, z: "" } as Shape);
              for (const [n, shape] of renumbered.entries()) {
                const next = numbers[n] as string;
                if (shape.id === id) z = next;
                else if (shape.z !== next)
                  write({ op: "update", id: shape.id, props: { z: next } }, member);
              }
            } else {
              z = zBetween(lower, upper);
            }
          }
        }
      }

      const from = item.transform ?? old?.transform;
      const nextTransform = by ? multiply(by, from ?? IDENTITY) : from;
      const isHidden = item.hidden ?? !!old?.hidden;
      const isLocked = item.locked ?? !!old?.locked;
      const shape: PathShape = {
        type: "path",
        id,
        z: z ?? old?.z ?? zAboveAll(),
        d: item.d ?? (old as PathShape).d,
        style,
        ...(nextTransform && !isIdentity(nextTransform) && { transform: nextTransform }),
        ...(isHidden && { hidden: true as const }),
        ...(isLocked && { locked: true as const }),
        ...(text && { text }),
        ...(image && { image }),
        ...(groups?.length && { groups: [...groups] }),
        ...(motion && { motion }),
        ...(groupMotions && { groupMotions }),
        ...(filter && { filter }),
        ...(groupFilters && { groupFilters }),
      };
      const box = boxOfItem.get(item);
      if (box !== undefined) setPathBox(shape, box);
      else passPathBox(old, shape);
      const current = shapeWithId(id, work.scene);
      if (!current || !sameShape(shape, current)) write({ op: "put", shape }, member);
      return id;
    };
    return {
      ids: items.map((item, i) => writeItem(item, memberAt(i))),
      patches,
    };
  };

  const update = (items: readonly (ShapeUpdate | ShapeDraft)[]): string[] => {
    if (destroyed) return [];
    const { ids, patches } = patchesOf(items, writesInModule);
    if (patches.length > 0) writeAsItsOwnStep(patches);
    return [...ids];
  };

  /** As `update`, for what the module works out from several shapes */
  const regroup = (
    ...given: Parameters<WasmStore["inModule"]["regroup"]> extends [boolean, ...infer Rest]
      ? Rest
      : never
  ): string[] | undefined => {
    if (!inModule) return undefined;
    const { ids, patches } = inModule.regroup(writesInModule, ...given);
    if (patches.length > 0) writeAsItsOwnStep(patches);
    return [...ids];
  };

  const shapeIds = (ids: readonly string[], onlySelectable = false): readonly string[] => {
    const { list, byId } = currentShapes();
    if (ids.every((id) => byId.has(id))) return ids;
    return (
      inModule?.shapeIds(ids, onlySelectable) ??
      shapeIdsOf(list, ids, (shape) => !onlySelectable || !(shape.hidden || shape.locked))
    );
  };

  const remove = (ids: readonly string[]): string[] => {
    checkIds("drawing.remove", ids);
    if (destroyed) return [];
    const done = regroup("remove", ids);
    if (done) return done;
    const { list, byId } = currentShapes();
    const asked = shapeIdsOf(list, ids);
    const withTheRestOfTheirGroups = [...asked, ...given(list, asked).shapes.map(({ id }) => id)];
    const removed = [...new Set(withTheRestOfTheirGroups)].filter((id) => byId.has(id));
    if (removed.length > 0) {
      writeAsItsOwnStep(removed.map((id): Patch => ({ op: "delete", id })));
    }
    return removed;
  };

  const givenBy = (ids: readonly string[]) => {
    const { list } = currentShapes();
    return given(list, shapeIdsOf(list, ids));
  };

  const group = (ids: readonly string[]): string | null => {
    checkIds("drawing.group", ids);
    if (destroyed) return null;
    const done = regroup("group", ids);
    if (done) return done[0] ?? null;
    const { id, writes } = grouped(
      givenBy(ids),
      idsNotIn(() => store.getScene(), groupIdsIn(store.getScene())),
    );
    update(writes);
    return id;
  };

  const ungroup = (ids: readonly string[]): string[] => {
    checkIds("drawing.ungroup", ids);
    if (destroyed) return [];
    const done = regroup("ungroup", ids);
    if (done) return done;
    const undone = ungrouped(
      givenBy(ids),
      idsNotIn(() => store.getScene(), groupIdsIn(store.getScene())),
    );
    update(undone.writes);
    return undone.ids;
  };

  const duplicate = (
    ids: readonly string[],
    options: { offset?: { x: number; y: number } } = {},
  ): string[] => {
    checkIds("drawing.duplicate", ids);
    const { x, y } = checkPoint("drawing.duplicate: offset", options?.offset ?? { x: 16, y: 16 });
    if (destroyed) return [];
    const done = regroup("duplicate", ids, x, y);
    if (done) return done;
    const { shapes: originals, whole } = givenBy(ids);
    const top = originals.at(-1);
    if (!top) return [];
    const newId = idsNotIn(() => store.getScene(), groupIdsIn(store.getScene()));
    const groupsOf = groupsOfCopies(whole, newId);
    const eachUnderTheOneBefore = originals.toReversed().map(({ transform, ...shape }) => {
      const [a, b, c, d, e, f] = transform ?? IDENTITY;
      return {
        ...shape,
        id: newId(),
        ...groupsOf(shape),
        transform: [a, b, c, d, e + x, f + y] as const,
        z: { above: top.id },
      };
    });
    const topToBottom = update(eachUnderTheOneBefore);
    return topToBottom.reverse();
  };

  const select = (ids: readonly string[]): boolean => {
    checkIds("drawing.select", ids);
    if (destroyed) return false;
    const { byId } = currentShapes();
    const asked = new Set(shapeIds(ids, true));
    setSelectedIds([...asked].filter((id) => byId.has(id)));
    schedule();
    notify();
    return selectedIds.length === asked.size;
  };

  const preview = (shape: ShapeDraft | null): void => {
    if (destroyed) return;
    if (shape === null) {
      if (draft) setDraft([]);
      return;
    }
    if (typeof shape !== "object") {
      throw new TypeError("drawing.preview: pass an object with d, or null");
    }
    const { d } = pathOf(shape.d, "drawing.preview");
    let transform: Matrix | undefined;
    if (shape.transform !== undefined) {
      try {
        transform = matrixOf(shape.transform, "transform");
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new ValidationError([{ path: "transform", message }]);
      }
    }
    const patch: Patch = {
      op: "put",
      shape: {
        type: "path",
        id: previewId,
        z: topZNow(),
        d,
        style: cloneStyle(shape.style ?? {}),
        ...(transform && !isIdentity(transform) && { transform }),
        ...(shape.text !== undefined && { text: textOf(shape.text, "drawing.preview") }),
        ...(shape.image !== undefined && { image: imageOf(shape.image, "drawing.preview") }),
      },
    };
    const checked = tryApplyPatch(store.getScene(), patch);
    if (!checked.ok) throw new ValidationError(checked.issues);
    setDraft([patch]);
  };

  let cursorBefore: string | undefined;
  const showCursor = (ofTheTool?: string): void => {
    if (ofTheTool) {
      cursorBefore ??= canvas.style.cursor;
      canvas.style.cursor = ofTheTool;
    } else if (cursorBefore !== undefined) {
      canvas.style.cursor = cursorBefore;
      cursorBefore = undefined;
    }
  };
  const tracker = trackPointer(canvas, {
    size: sheet,
    view: viewWithFit,
    get hover() {
      const cursor = tool && toolFunction(tool).cursor;
      if (!cursor || tracker.active || drawFrame) return undefined;
      return (sample: PointerSample | null) => {
        if (sample && gestures?.ownsPress(sample.event)) return;
        showCursor(sample ? cursor(sample, envSharedByEveryDragAndOverlay) : undefined);
      };
    },
    start(sample) {
      if (destroyed || !tool || drawFrame || gestures?.ownsPress(sample.event)) return null;
      let alive = true;
      const finish = (): void => {
        alive = false;
        dragBase = null;
        inModule?.press(false);
        setDraft([]);
      };
      if (inModule) inModule.press(true);
      else dragBase = store.getScene();
      const env = {
        ...envSharedByEveryDragAndOverlay,
        setDraft(patches: typeof dragDraft, along?: readonly ShapeId[]) {
          if (alive) setDraft(patches, along);
        },
      };
      let drag: Drag | null;
      try {
        drag = toolFunction(tool)(sample, env);
      } catch (error) {
        finish();
        throw error;
      }
      if (!drag) {
        finish();
        return null;
      }
      const inner = drag;
      return {
        move(samples) {
          if (!destroyed) inner.move?.(samples);
        },
        end(last) {
          if (destroyed) return;
          dragBase = null;
          inModule?.press(false);
          ending = true;
          viewChangedWhileEnding = false;
          try {
            inner.end?.(last);
          } finally {
            ending = false;
            finish();
            notify(viewChangedWhileEnding);
          }
        },
        cancel() {
          if (destroyed) return;
          try {
            inner.cancel?.();
          } finally {
            finish();
            notify();
          }
        },
      };
    },
  });

  const drawing: Drawing = new (class implements Drawing {
    get tool(): Tool | null {
      return tool;
    }
    set tool(next: Tool | null) {
      if (destroyed) return;
      tracker.cancel();
      if (next !== tool) {
        endTool();
        showCursor();
      }
      tool = next;
      schedule();
    }
    get color(): string {
      return pen.color;
    }
    set color(next: string) {
      if (!destroyed) pen.color = checkColor(next);
    }
    get fill(): string | null {
      return pen.fill;
    }
    set fill(next: string | null) {
      if (!destroyed) pen.fill = checkFill(next);
    }
    get lineWidth(): number {
      return pen.lineWidth;
    }
    set lineWidth(next: number) {
      if (!destroyed) pen.lineWidth = checkPositive("drawing.lineWidth", next);
    }
    get view(): CanvasView {
      return currentView();
    }
    changeCanvas(change: CanvasChange): void {
      changeCanvas(change);
    }
    get active(): boolean {
      return !destroyed && tracker.active;
    }
    get width(): number {
      return sheet().width;
    }
    get height(): number {
      return sheet().height;
    }
    get canUndo(): boolean {
      return hasUndo(store) && typeof store.undo === "function" && store.canUndo === true;
    }
    get canRedo(): boolean {
      return hasUndo(store) && typeof store.redo === "function" && store.canRedo === true;
    }
    undo(): void {
      if (!destroyed && hasUndo(store)) store.undo?.();
    }
    redo(): void {
      if (!destroyed && hasUndo(store)) store.redo?.();
    }
    toSVG(options?: ToSVGOptions): string {
      return inModule?.svg(options) ?? renderToSVG(store.getScene(), options);
    }
    toBlob(options?: ToBlobOptions): Promise<Blob> {
      return renderToBlob(store.getScene(), options, inModule && (() => inModule.painter.atRest()));
    }
    toJSON(): DrawingData {
      return sceneToData(settled());
    }
    pointOf(event: Readonly<{ clientX: number; clientY: number }>): DOMPoint {
      const { x, y } = toScenePoint(
        contentBox(canvas),
        sheet(),
        event.clientX,
        event.clientY,
        viewWithFit(),
      );
      return new DOMPoint(x, y);
    }
    get shapes(): readonly ShapeData[] {
      return currentShapes().list;
    }
    getByIds(ids: readonly string[]): ShapeData[] {
      return getByIds(ids);
    }
    update(shapes: readonly (ShapeUpdate | ShapeDraft)[]): string[] {
      return update(shapes);
    }
    remove(ids: readonly string[]): string[] {
      return remove(ids);
    }
    duplicate(ids: readonly string[], options?: { offset?: { x: number; y: number } }): string[] {
      return duplicate(ids, options);
    }
    group(ids: readonly string[]): string | null {
      return group(ids);
    }
    ungroup(ids: readonly string[]): string[] {
      return ungroup(ids);
    }
    get selection(): ShapeSelection {
      return shownSelection();
    }
    select(ids: readonly string[]): boolean {
      return select(ids);
    }
    preview(shape: ShapeDraft | null): void {
      preview(shape);
    }
    cancel(): void {
      if (destroyed) return;
      tracker.cancel();
      if (draft) setDraft([]);
    }
    finishTool(): boolean {
      if (destroyed || !tool) return false;
      const finish = toolFunction(tool).finish;
      return finish ? finish() !== false : false;
    }
    redraw(): void {
      drawNow();
    }
    destroy(): void {
      if (destroyed) return;
      tracker.cancel();
      endTool();
      destroyed = true;
      listeners.clear();
      writeListeners.clear();
      freezeListeners.clear();
      painters.clear();
      attachedCanvases.delete(canvas);
      showCursor();
      gestures?.destroy();
      tracker.destroy();
      unsubscribe();
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      clearTimeout(sharpTimer);
      layers.clear();
      canvas.ownerDocument?.fonts?.removeEventListener("loadingdone", paintLayersAnew);
      canvas.style.touchAction = previousTouchAction;
      if (pinned) {
        canvas.style.width = pinned.width;
        canvas.style.height = pinned.height;
      }
      if (!hadStyleAttribute && canvas.getAttribute("style") === "")
        canvas.removeAttribute("style");
    }
    onChange(listener: (change: DrawingChange) => void): () => void {
      if (typeof listener !== "function") {
        throw new TypeError("drawing.onChange: pass a function");
      }
      if (destroyed) return () => {};
      const own = (change: DrawingChange): void => listener(change);
      listeners.add(own);
      return () => {
        listeners.delete(own);
      };
    }
  })();

  const previousTouchAction = canvas.style.touchAction;
  const hadStyleAttribute = canvas.hasAttribute("style");
  canvas.style.touchAction = "none";
  let writing = false;
  const unsubscribe = store.onChange(() => {
    schedule();
    if (destroyed || writing) return;
    pruneSelection();
    notify();
  });
  setShownArea(drawing, () => ({ x: zoomed.x, y: zoomed.y, ...shown() }));
  internals.set(drawing, {
    writeShapes(input) {
      if (destroyed) return false;
      let all = true;
      const changes: Record<ShapeId, Shape | null> = {};
      let any = false;
      for (const [id, value] of Object.entries(input)) {
        const now = shapeWithId(id);
        const shape = value === null ? null : shapeToWrite(id, value);
        if (shape === undefined) all = false;
        else if (shape ? !sameValues(now, shape) : now) {
          changes[id] = shape;
          any = true;
        }
      }
      if (!any) return all;
      if (dragBase) dragBase = { ...dragBase, shapes: withChanges(dragBase.shapes, changes) };
      writing = true;
      try {
        store.writeOutsideHistory(changes);
      } finally {
        writing = false;
      }
      const selected = selectedIds;
      pruneSelection();
      publishOnlyWritten(Object.keys(changes), selectedIds !== selected);
      return all;
    },
    onWrite: listenerOf(writeListeners),
    freezeShapes(ids) {
      if (destroyed) return;
      const next = new Set(ids);
      if (next.size === frozen.size && [...next].every((id) => frozen.has(id))) return;
      frozen = next;
      inModule?.freeze(next);
      shownMemo = null;
      const selected = selectedIds;
      pruneSelection();
      if (selectedIds !== selected) publishOnlyWritten([], true);
      schedule();
      callAll(freezeListeners, {}, false, false);
    },
    frozenShapes: () => frozen,
    onFreeze: listenerOf(freezeListeners),
    canvas,
    env: envSharedByEveryDragAndOverlay,
    patchesOf: (shapes) => patchesOf(shapes),
    align: (ids, axis, place) => regroup("align", ids, axis, place),
    destroyed: () => destroyed,
    images,
    insetStart(inset) {
      startInset = inset;
      placeViewAfterCanvasOrFitChanged();
    },
    onPaint(painter) {
      if (destroyed) return () => {};
      painters.add(painter);
      schedule();
      return () => {
        painters.delete(painter);
      };
    },
  });
  // A text painted before its font was there
  canvas.ownerDocument?.fonts?.addEventListener("loadingdone", paintLayersAnew);
  const observer = new ResizeObserver(resize);
  // Safari throws on box: "device-pixel-content-box"
  if (
    typeof ResizeObserverEntry !== "undefined" &&
    "devicePixelContentBoxSize" in ResizeObserverEntry.prototype
  ) {
    observer.observe(canvas, { box: "device-pixel-content-box" });
  } else {
    observer.observe(canvas);
  }
  resize();
  drawNow();
  if (options.zoom) {
    gestures = (options.zoom as unknown as ZoomGesturesFunction)(
      canvas,
      drawing,
      tracker.cancel,
      {
        ...envSharedByEveryDragAndOverlay,
        selection: () => (drawFrame ? [] : selectedIds),
        setDraft,
      },
      wheelScrollsTheDrawing,
    );
  }
  attachedCanvases.add(canvas);

  return drawing;
}
