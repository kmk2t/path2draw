import { renderToBlob } from "../canvas/blob.ts";
import { clearScene, drawShapes } from "../canvas/draw.ts";
import { sceneFromData, sceneToData } from "../core/data.ts";
import {
  newShapeId,
  type Patch,
  PathData,
  renderToSVG,
  type Scene,
  type Shape,
  type ShapeId,
  type ShapeProps,
  type Style,
  sortedShapes,
  topZ,
  tryApplyPatch,
  ValidationError,
  zBetween,
} from "../core/index.ts";
import { determinant, fromDOMMatrix2DInit, IDENTITY, type Matrix } from "../core/matrix.ts";
import { createSceneStore } from "../core/memory-store.ts";
import { parsePathData } from "../core/parse.ts";
import { changedShapes, withChanges } from "../core/shape-changes.ts";
import type { SceneStore } from "../core/store.ts";
import { isObj, validateShape, validateStyle } from "../core/validate.ts";
import type {
  Drawing,
  DrawingData,
  DrawOptions,
  PathInfo,
  PathStyle,
  PathUpdate,
  ShapeChanges as PublicShapeChanges,
  ShapeInput,
  ToBlobOptions,
  ToSVGOptions,
} from "../publicInterface.ts";
import { bitmapSize } from "./bitmap-size.ts";
import { createHitTester, touchable } from "./hit.ts";
import { shapeGeometry, shapePathData } from "./shape-d.ts";
import { ShapePaths } from "./shape-paths.ts";
import { MAX_COLOR_LENGTH, type Tool, type ToolEnv, toolFunction } from "./tool.ts";
import {
  contentBox,
  contentSize,
  type Drag,
  toScenePoint,
  trackPointer,
  type View,
} from "./track.ts";
import type { ZoomGesturesFunction, ZoomGesturesParts } from "./zoom.ts";

export type {
  Drawing,
  DrawingData,
  DrawOptions,
  PathInfo,
  PathStyle,
  PathUpdate,
  ShapeInput,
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
  | "beforeDraw"
  | "afterDraw"
>;

interface ShapeChanges {
  style?: Style;
  transform?: Matrix;
  hidden?: boolean;
  locked?: boolean;
  shape?: ShapeInput;
}

interface DrawingParts {
  getTool(): Tool | null;
  pen: { color: string; fill: string | null; lineWidth: number };
  maxZoom: number;
  view(): View;
  setView(zoom: number, x: number, y: number): void;
  shown(): { width: number; height: number };
  getFit(): Fit;
  setFit(fit: Fit): void;
  unitsPerPixel(): { x: number; y: number };
  setTool(tool: Tool | null): void;
  finishTool(): boolean;
  isActive(): boolean;
  store: SceneStore;
  pointOf(event: Readonly<{ clientX: number; clientY: number }>): DOMPoint;
  paths(): readonly Path2D[];
  sceneWithoutDrag(): Scene;
  add(shape: ShapeInput, style?: Style): Path2D;
  remove(path: Path2D): boolean;
  clear(): void;
  pathAt(x: number, y: number, tolerance?: number): Path2D | undefined;
  update(path: Path2D, changes: ShapeChanges): Path2D | undefined;
  reorder(path: Path2D, index: number): boolean;
  apply(shapes: PublicShapeChanges): boolean;
  selected(): Path2D | null;
  select(path: Path2D | null): boolean;
  shownShape(shape: Path2D | string): Shape | undefined;
  preview(shape: ShapeInput | null, style?: Style): void;
  cancel(): void;
  redraw(): void;
  destroy(): void;
  isDestroyed(): boolean;
}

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

// `EventTarget` with the overloads of `Drawing`, so that a `"change"` listener gets a `DrawingChangeEvent`
const DrawingEventTarget = EventTarget as unknown as new () => Pick<Drawing, keyof EventTarget>;

class DrawingImpl extends DrawingEventTarget implements Drawing {
  readonly #parts: DrawingParts;

  constructor(parts: DrawingParts) {
    super();
    this.#parts = parts;
  }

  get tool(): Tool | null {
    return this.#parts.getTool();
  }
  set tool(next: Tool | null) {
    this.#parts.setTool(next);
  }
  get color(): string {
    return this.#parts.pen.color;
  }
  set color(next: string) {
    if (this.#parts.isDestroyed()) return;
    this.#parts.pen.color = checkColor(next);
  }
  get fill(): string | null {
    return this.#parts.pen.fill;
  }
  set fill(next: string | null) {
    if (this.#parts.isDestroyed()) return;
    this.#parts.pen.fill = checkFill(next);
  }
  get lineWidth(): number {
    return this.#parts.pen.lineWidth;
  }
  set lineWidth(next: number) {
    if (this.#parts.isDestroyed()) return;
    this.#parts.pen.lineWidth = checkLineWidth(next);
  }
  get fit(): Fit {
    return this.#parts.getFit();
  }
  set fit(next: Fit) {
    if (this.#parts.isDestroyed()) return;
    this.#parts.setFit(checkFit("drawing.fit", next));
  }
  get zoom(): number {
    return this.#parts.view().zoom;
  }
  set zoom(next: number) {
    if (this.#parts.isDestroyed()) return;
    checkZoom("zoom", next);
    const { x, y } = this.#parts.view();
    const shown = this.#parts.shown();
    this.zoomAt(next, x + shown.width / 2, y + shown.height / 2);
  }
  get maxZoom(): number {
    return this.#parts.maxZoom;
  }
  zoomAt(zoom: number, x: number, y: number): void {
    if (this.#parts.isDestroyed()) return;
    checkZoom("zoomAt", zoom);
    checkFinite("zoomAt", x, y);
    const view = this.#parts.view();
    const next = Math.min(this.#parts.maxZoom, Math.max(1, zoom));
    this.#parts.setView(
      next,
      x - ((x - view.x) * view.zoom) / next,
      y - ((y - view.y) * view.zoom) / next,
    );
  }
  panBy(dx: number, dy: number): void {
    if (this.#parts.isDestroyed()) return;
    checkFinite("panBy", dx, dy);
    const { zoom, x, y } = this.#parts.view();
    const units = this.#parts.unitsPerPixel();
    if (units.x > 0 && units.y > 0) this.#parts.setView(zoom, x + dx * units.x, y + dy * units.y);
  }
  get active(): boolean {
    return this.#parts.isActive();
  }
  get width(): number {
    return this.#parts.store.getScene().width;
  }
  get height(): number {
    return this.#parts.store.getScene().height;
  }
  get canUndo(): boolean {
    const { store } = this.#parts;
    return hasUndo(store) && typeof store.undo === "function" && store.canUndo === true;
  }
  get canRedo(): boolean {
    const { store } = this.#parts;
    return hasUndo(store) && typeof store.redo === "function" && store.canRedo === true;
  }
  undo(): void {
    if (this.#parts.isDestroyed()) return;
    const { store } = this.#parts;
    if (hasUndo(store)) store.undo?.();
  }
  redo(): void {
    if (this.#parts.isDestroyed()) return;
    const { store } = this.#parts;
    if (hasUndo(store)) store.redo?.();
  }
  toSVG(options?: ToSVGOptions): string {
    return renderToSVG(this.#parts.store.getScene(), options);
  }
  toBlob(options?: ToBlobOptions): Promise<Blob> {
    return renderToBlob(this.#parts.store.getScene(), options);
  }
  toJSON(): DrawingData {
    return sceneToData(this.#parts.sceneWithoutDrag());
  }
  pointOf(event: Readonly<{ clientX: number; clientY: number }>): DOMPoint {
    return this.#parts.pointOf(event);
  }
  get paths(): readonly Path2D[] {
    return this.#parts.paths();
  }
  add(shape: ShapeInput, style?: Style): Path2D {
    return this.#parts.add(shape, style);
  }
  remove(path: Path2D): boolean {
    return this.#parts.remove(path);
  }
  clear(): void {
    this.#parts.clear();
  }
  pathAt(x: number, y: number, tolerance?: number): Path2D | undefined {
    return this.#parts.pathAt(x, y, tolerance);
  }
  get(target: Path2D | string): PathInfo | undefined {
    const shape = this.#parts.shownShape(target);
    if (!shape) return undefined;
    const { style } = shape;
    const geometry = shapeGeometry(shape);
    const box = geometry?.bounds;
    return {
      id: shape.id,
      d: geometry?.d,
      style: { ...style, ...(style.lineDash ? { lineDash: [...style.lineDash] } : {}) },
      transform: new DOMMatrix([...(shape.transform ?? IDENTITY)]),
      bounds: box ? new DOMRectReadOnly(box.x, box.y, box.width, box.height) : null,
      hidden: !!shape.hidden,
      locked: !!shape.locked,
    };
  }
  update(path: Path2D, changes: PathUpdate): Path2D | undefined {
    const { transform, ...rest } = changes;
    return this.#parts.update(
      path,
      transform === undefined ? rest : { ...rest, transform: checkScaleAndMove(transform) },
    );
  }
  reorder(path: Path2D, index: number): boolean {
    return this.#parts.reorder(path, index);
  }
  apply(shapes: PublicShapeChanges): boolean {
    return this.#parts.apply(shapes);
  }
  get selected(): Path2D | null {
    return this.#parts.selected();
  }
  select(path: Path2D | null): boolean {
    return this.#parts.select(path);
  }
  preview(shape: ShapeInput | null, style?: Style): void {
    this.#parts.preview(shape, style);
  }
  cancel(): void {
    this.#parts.cancel();
  }
  finishTool(): boolean {
    return this.#parts.finishTool();
  }
  redraw(): void {
    this.#parts.redraw();
  }
  destroy(): void {
    this.#parts.destroy();
  }
  watch(listener: () => void): () => void {
    if (this.#parts.isDestroyed()) {
      listener();
      return () => {};
    }
    const listenerOfThisWatch = (): void => listener();
    const stop = (): void => this.removeEventListener("change", listenerOfThisWatch);
    this.addEventListener("change", listenerOfThisWatch);
    try {
      listener();
    } catch (error) {
      stop();
      throw error;
    }
    return stop;
  }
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

function styleAtScale(style: Style, scale: number): Style {
  const times = (n: number): number => +(n * scale).toPrecision(12);
  const { strokeStyle, lineWidth, lineDash, lineDashOffset } = style;
  return {
    ...style,
    ...(scale !== 1 &&
      (strokeStyle !== undefined || lineWidth !== undefined) && {
        lineWidth: times(lineWidth ?? 1),
      }),
    ...(lineDash && { lineDash: lineDash.map(times) }),
    ...(lineDashOffset !== undefined && { lineDashOffset: times(lineDashOffset) }),
  };
}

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

function checkLineWidth(width: unknown): number {
  if (typeof width !== "number") {
    throw new TypeError("drawing.lineWidth: pass a number");
  }
  if (!Number.isFinite(width) || width <= 0) {
    throw new RangeError("drawing.lineWidth: pass a finite number greater than 0");
  }
  return width;
}

type Fit = Drawing["fit"];

function checkFit(member: string, fit: unknown): Fit {
  if (fit === "contain" || fit === "width") return fit;
  if (typeof fit === "object" && fit !== null && "width" in fit) {
    return { width: checkPositive(`${member}.width`, fit.width) };
  }
  throw new TypeError(`${member}: pass "contain", "width" or { width }`);
}

function checkZoom(member: string, zoom: unknown): void {
  if (typeof zoom !== "number") {
    throw new TypeError(`drawing.${member}: pass a number as the zoom`);
  }
  if (!Number.isFinite(zoom)) {
    throw new RangeError(`drawing.${member}: pass a finite number as the zoom`);
  }
}

function checkFinite(member: string, ...values: unknown[]): void {
  for (const value of values) {
    if (typeof value !== "number") {
      throw new TypeError(`drawing.${member}: pass finite numbers`);
    }
    if (!Number.isFinite(value)) {
      throw new RangeError(`drawing.${member}: pass finite numbers`);
    }
  }
}

function checkPositive(member: string, value: unknown): number {
  if (typeof value !== "number") {
    throw new TypeError(`${member}: pass a number`);
  }
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${member}: pass a finite number greater than 0`);
  }
  return value;
}

function checkMaxZoom(member: string, value: unknown): number {
  if (typeof value !== "number") {
    throw new TypeError(`${member}: pass a number`);
  }
  if (!Number.isFinite(value) || value < 1) {
    throw new RangeError(`${member}: pass a finite number of at least 1`);
  }
  return value;
}

function checkScaleAndMove(transform: DOMMatrix2DInit): Matrix {
  const m = fromDOMMatrix2DInit(transform);
  const [a, b, c, d] = m;
  if (!(m.every(Number.isFinite) && a > 0 && b === 0 && c === 0 && a === d)) {
    throw new RangeError(
      "drawing.update: pass a scale and a move as `transform`: finite, a = d > 0, b = c = 0",
    );
  }
  return m;
}

function plainCopyOrUndefined(value: unknown): unknown {
  try {
    return structuredClone(value);
  } catch {
    return undefined;
  }
}

function validShape(value: unknown): value is Shape {
  if (!validateShape(value).ok) return false;
  const shape = value as Shape;
  return shape.type !== "path" || !parsePathData(shape.d).error;
}

function patchesThatNumberTheZInOrder(shapes: readonly Shape[]): Patch[] {
  const width = shapes.length.toString(36).length;
  return shapes.map((s, i) => ({
    op: "update",
    id: s.id,
    props: { z: `${i.toString(36).padStart(width, "0")}V` },
  }));
}

function createHitContext(): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D {
  const surface =
    typeof OffscreenCanvas === "function"
      ? new OffscreenCanvas(1, 1)
      : Object.assign(document.createElement("canvas"), { width: 1, height: 1 });
  const ctx = surface.getContext("2d");
  if (!ctx) throw new Error("draw: cannot get a 2d context for hit testing");
  return ctx;
}

function createStore(canvas: HTMLCanvasElement, options: DrawOptions): SceneStore {
  const { data, background, historyLimit } = options;
  const limit = historyLimit === undefined ? {} : { historyLimit };
  if (data !== undefined) return createSceneStore(sceneFromData(data), limit);
  const explicitWidth =
    options.width === undefined ? undefined : checkPositive("draw: width", options.width);
  const explicitHeight =
    options.height === undefined ? undefined : checkPositive("draw: height", options.height);
  if (background !== undefined) checkColor(background, "draw: background");
  const shown = contentSize(canvas);
  const width = explicitWidth ?? shown.width;
  const height = explicitHeight ?? shown.height;
  if (!(width > 0 && height > 0)) {
    throw new TypeError("draw: give the canvas a CSS size, or pass `width` and `height`");
  }
  return createSceneStore(
    { width, height, ...(background === undefined ? {} : { background }) },
    limit,
  );
}

/** How far the shown height may be from the height the drawing's aspect ratio gives before `draw` warns: whole-pixel rounding, or this fraction */
const ASPECT_SLACK_PX = 2;
const ASPECT_SLACK = 0.02;

export function draw(canvas: HTMLCanvasElement, options: DrawOptions = {}): Drawing {
  return attachDrawingToStore(canvas, createStore(canvas, options), options);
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
    lineWidth: checkLineWidth(lineWidth),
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
      : checkMaxZoom("draw: maxZoom", options.maxZoom);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("draw: cannot get a 2d context");

  const cache = new ShapePaths();
  const hit = createHitTester(createHitContext(), { cache });
  let tool: Tool | null = options.tool ?? null;
  let draft: readonly Patch[] = [];
  const previewId = newShapeId();
  let dragBase: Scene | null = null;
  // A tool may write more than once while it ends (the pen writes its curves, then the step commits):
  // `"change"` waits for the end, so that a drag fires it once
  let ending = false;
  let changedWhileEnding = false;
  let handles: { scene: Scene | null; base: Scene | null; list: readonly Path2D[] } = {
    scene: null,
    base: null,
    list: [],
  };

  let settledMemo: { scene: Scene; base: Scene; value: Scene } | null = null;
  const settled = (): Scene => {
    const scene = store.getScene();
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

  let shapesAtLastChange = store.getScene().shapes;
  const fireChange = (changes: Record<ShapeId, Shape | null>, applied: boolean): void => {
    shapesAtLastChange = withChanges(shapesAtLastChange, changes);
    const shapes = structuredClone(changes);
    drawing.dispatchEvent(Object.assign(new Event("change"), { shapes, applied }));
  };
  let applying = false;
  const fireChangeOfTheScene = (): void =>
    fireChange(dragBase ? {} : changedShapes(shapesAtLastChange, settled().shapes), false);
  const fireChangeOfShapesHeldBackByThePress = (): void => {
    const held = changedShapes(shapesAtLastChange, settled().shapes);
    if (Object.keys(held).length > 0) fireChange(held, false);
  };

  const currentPaths = (): readonly Path2D[] => {
    const scene = store.getScene();
    if (handles.scene === scene && handles.base === dragBase) return handles.list;
    const next = sortedShapes(settled()).map((shape) => cache.get(shape));
    const same = next.length === handles.list.length && next.every((p, i) => p === handles.list[i]);
    handles = { scene, base: dragBase, list: same ? handles.list : next };
    return handles.list;
  };

  const shapeOf = (path: Path2D): Shape | undefined => cache.shapeOf(path, settled().shapes);

  const shapeWithId = (id: ShapeId | null, { shapes } = store.getScene()): Shape | undefined =>
    id !== null && Object.hasOwn(shapes, id) ? shapes[id] : undefined;

  const handleOf = (id: ShapeId | null): Path2D | undefined => {
    const shape = shapeWithId(id);
    return shape && cache.get(shape);
  };

  const pathData = (shape: ShapeInput, method: string): string => {
    let d: string;
    if (typeof shape === "string") d = shape;
    else {
      if (typeof shape !== "function") {
        throw new TypeError(
          `drawing.${method}: pass SVG path data (a string) or a function that draws on a CanvasPath; a Path2D object cannot be passed in`,
        );
      }
      const recorder = new PathData();
      shape(recorder);
      d = recorder.toString();
    }
    const { error } = parsePathData(d);
    if (error) {
      const at =
        error.index < d.length
          ? `at character ${error.index + 1} of ${d.length}`
          : "at the end of the path data";
      throw new ValidationError(
        [{ path: "d", code: "invalid_path", offset: error.index, message: error.message }],
        `d: ${error.message} (${at})`,
      );
    }
    return d;
  };
  let frame = 0;
  let destroyed = false;
  let zoomed: View = { zoom: 1, x: 0, y: 0 };
  let fit = checkFit("draw: fit", options.fit ?? "contain");
  let gestures: ZoomGesturesParts | null = null;
  const baseWidth = (width: number): number | undefined =>
    fit === "contain" ? undefined : fit === "width" ? width : fit.width;
  const viewWithFit = (): View =>
    fit === "contain" ? zoomed : { ...zoomed, baseWidth: baseWidth(store.getScene().width) };
  const unitsPerPixel = (): { x: number; y: number } => {
    const { width, height } = contentBox(canvas);
    const scene = store.getScene();
    const base = baseWidth(scene.width);
    const x = (base ?? scene.width) / (width * zoomed.zoom);
    return { x, y: base === undefined ? scene.height / (height * zoomed.zoom) : x };
  };
  const shown = (zoom = zoomed.zoom): { width: number; height: number } => {
    const scene = store.getScene();
    const base = baseWidth(scene.width);
    const width = (base ?? scene.width) / zoom;
    if (base === undefined) return { width, height: scene.height / zoom };
    const box = contentBox(canvas);
    return {
      width,
      height: box.width > 0 ? (width * box.height) / box.width : scene.height / zoom,
    };
  };
  const scrollable = (): boolean => {
    if (zoomed.zoom > 1) return true;
    const scene = store.getScene();
    const area = shown();
    return area.width < scene.width || area.height < scene.height;
  };

  const view = (): Scene => {
    const base = store.getScene();
    if (draft.length === 0) return base;
    let scene = base;
    for (const patch of draft) {
      const r = tryApplyPatch(scene, patch);
      if (r.ok) scene = r.value;
    }
    return scene;
  };

  const drawNow = (): void => {
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    if (destroyed || canvas.width === 0 || canvas.height === 0) return;
    const scene = view();
    const { zoom, x, y } = zoomed;
    const base = baseWidth(scene.width);
    const sx = (canvas.width / (base ?? scene.width)) * zoom;
    const sy = base === undefined ? (canvas.height / scene.height) * zoom : sx;
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    try {
      ctx.setTransform(sx, 0, 0, sy, -x * sx, -y * sy);
      if (base !== undefined) {
        ctx.beginPath();
        ctx.rect(0, 0, scene.width, scene.height);
        ctx.clip();
      }
      paint(scene);
    } finally {
      ctx.restore();
    }
  };

  const paint = (scene: Scene): void => {
    clearScene(ctx, scene);
    if (options.beforeDraw) {
      ctx.save();
      try {
        options.beforeDraw(ctx);
      } finally {
        ctx.restore();
      }
    }
    drawShapes(ctx, scene, { cache });
    cache.prune((id) => !!shapeWithId(id, scene));
    ctx.save();
    try {
      if (tool) toolFunction(tool).overlay?.(ctx, scene, envSharedByEveryDragAndOverlay);
      ctx.restore();
      ctx.save();
      options.afterDraw?.(ctx);
    } finally {
      ctx.restore();
    }
  };

  const schedule = (): void => {
    if (frame || destroyed) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      drawNow();
    });
  };

  const setDraft = (patches: readonly Patch[]): void => {
    if (destroyed) return;
    draft = patches;
    schedule();
  };

  let selectedIdAlsoWhileItsShapeIsGone: ShapeId | null = null;
  let selectedPath: Path2D | null = null;
  const updateSelectedPathAndFireSelect = (): void => {
    if (destroyed) return;
    const shape = shapeWithId(selectedIdAlsoWhileItsShapeIsGone);
    if (shape && !touchable(shape)) selectedIdAlsoWhileItsShapeIsGone = null;
    const path = handleOf(selectedIdAlsoWhileItsShapeIsGone) ?? null;
    if (path === selectedPath) return;
    selectedPath = path;
    schedule();
    drawing.dispatchEvent(new Event("select"));
  };
  const envSharedByEveryDragAndOverlay = {
    store,
    hit,
    handleOf,
    select(id: ShapeId | null): void {
      if (destroyed) return;
      selectedIdAlsoWhileItsShapeIsGone = id;
      updateSelectedPathAndFireSelect();
    },
    selected: () => selectedIdAlsoWhileItsShapeIsGone,
    unitsPerPixel: () => unitsPerPixel().x,
    redraw: schedule,
    color: () => pen.color,
    fill: () => pen.fill,
    lineWidth: () => pen.lineWidth,
  } satisfies Omit<ToolEnv, "setDraft">;

  let pinned: { width: string; height: string } | null = null;

  /** A canvas without a CSS size is shown at its bitmap size, so a larger bitmap makes it grow. */
  const pin = (width: number, height: number): void => {
    pinned ??= { width: canvas.style.width, height: canvas.style.height };
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  };

  let warnedAspect = false;
  const warnAspect = (scene: Scene): void => {
    if (warnedAspect || fit !== "contain") return;
    const { width: shownWidth, height: shownHeight } = contentSize(canvas);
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
    if (shownWidth <= 0 || shownHeight <= 0) return;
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
    setView(zoomed.zoom, zoomed.x, zoomed.y);
    warnAspect(store.getScene());
  };

  const setView = (zoom: number, x: number, y: number, force = false): void => {
    if (destroyed) return;
    const { width, height } = store.getScene();
    const area = shown(zoom);
    const next = {
      zoom,
      x: Math.max(0, Math.min(width - area.width, x)),
      y: Math.max(0, Math.min(height - area.height, y)),
    };
    const same = next.zoom === zoomed.zoom && next.x === zoomed.x && next.y === zoomed.y;
    if (same && !force) return;
    zoomed = next;
    schedule();
    drawing.dispatchEvent(new Event("zoom"));
  };

  const tracker = trackPointer(canvas, {
    size: () => store.getScene(),
    view: viewWithFit,
    start(sample) {
      if (destroyed || !tool || gestures?.ownsPress(sample.event)) return null;
      let alive = true;
      const finish = (): void => {
        alive = false;
        dragBase = null;
        setDraft([]);
      };
      dragBase = store.getScene();
      const env = {
        ...envSharedByEveryDragAndOverlay,
        setDraft(patches: readonly Patch[]) {
          if (alive) setDraft(patches);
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
          ending = true;
          changedWhileEnding = false;
          try {
            inner.end?.(last);
          } finally {
            ending = false;
            finish();
            if (!destroyed) {
              if (changedWhileEnding) fireChangeOfTheScene();
              else fireChangeOfShapesHeldBackByThePress();
            }
          }
        },
        cancel() {
          if (destroyed) return;
          try {
            inner.cancel?.();
          } finally {
            finish();
            if (!destroyed) fireChangeOfShapesHeldBackByThePress();
          }
        },
      };
    },
  });

  const drawing: DrawingImpl = new DrawingImpl({
    getTool: () => tool,
    pen,
    maxZoom,
    view: () => zoomed,
    setView,
    shown: () => shown(),
    getFit: () => fit,
    setFit(next) {
      if (
        destroyed ||
        next === fit ||
        (typeof next === "object" && typeof fit === "object" && next.width === fit.width)
      )
        return;
      fit = next;
      setView(zoomed.zoom, zoomed.x, zoomed.y, true);
      warnAspect(store.getScene());
    },
    unitsPerPixel,
    setTool(next) {
      if (destroyed) return;
      tracker.cancel();
      tool = next;
      schedule();
    },
    finishTool() {
      if (destroyed || !tool) return false;
      const finish = toolFunction(tool).finish;
      return finish ? finish() !== false : false;
    },
    isActive: () => !destroyed && tracker.active,
    store,
    pointOf(event) {
      const { x, y } = toScenePoint(
        contentBox(canvas),
        store.getScene(),
        event.clientX,
        event.clientY,
        viewWithFit(),
      );
      return new DOMPoint(x, y);
    },
    paths: currentPaths,
    sceneWithoutDrag: settled,
    add(shape, style = {}) {
      if (destroyed) return new Path2D();
      const d = pathData(shape, "add");
      const id = newShapeId();
      const added: Shape = {
        type: "path",
        id,
        z: topZ(store.getScene()),
        d,
        style: cloneStyle(style),
      };
      store.apply({ op: "put", shape: added });
      if (draft.length > 0) setDraft([]);
      return cache.get(shapeWithId(id) ?? added);
    },
    remove(path) {
      if (destroyed) return false;
      const shape = shapeOf(path);
      if (!shape) return false;
      store.apply({ op: "delete", id: shape.id });
      return true;
    },
    clear() {
      if (destroyed) return;
      tracker.cancel();
      if (draft.length > 0) setDraft([]);
      const ids = Object.keys(store.getScene().shapes);
      if (ids.length > 0) store.apply(ids.map((id): Patch => ({ op: "delete", id })));
    },
    pathAt(x, y, tolerance = 4) {
      const shape = hit.pick(settled(), x, y, tolerance);
      return shape && cache.get(shape);
    },
    update(path, changes) {
      if (destroyed) return undefined;
      if (changes.style !== undefined) {
        const checked = validateStyle(changes.style);
        if (!checked.ok) throw new ValidationError(checked.issues);
      }
      const d = changes.shape === undefined ? undefined : pathData(changes.shape, "update");
      const old = shapeOf(path);
      if (!old) return undefined;

      let style: Style = old.style;
      let transform = old.transform;
      let reshaped = false;
      if (d !== undefined) {
        const shown = shapePathData(old);
        if (shown === undefined) return undefined;
        reshaped = d !== shown && !(!old.transform && old.type === "path" && d === old.d);
        if (reshaped) {
          const scale = old.transform ? Math.sqrt(Math.abs(determinant(old.transform))) : 1;
          style = styleAtScale(old.style, scale);
          transform = undefined;
        }
      }
      const props: ShapeProps = {};
      if (changes.style !== undefined) {
        const before: Record<string, unknown> = { ...style };
        const next: Record<string, unknown> = cloneStyle({
          ...before,
          ...changes.style,
        }) as Record<string, unknown>;
        const same =
          Object.keys(next).length === Object.keys(before).length &&
          Object.entries(next).every(
            ([key, v]) => JSON.stringify(v) === JSON.stringify(before[key]),
          );
        if (!same) {
          style = next as Style;
          props.style = style;
        }
      }
      if (changes.transform !== undefined) {
        const before = transform ?? IDENTITY;
        const asked = changes.transform;
        if (asked.some((v, i) => v !== before[i])) {
          const identity = asked.every((v, i) => v === IDENTITY[i]);
          transform = identity ? undefined : asked;
          props.transform = transform ?? null;
        }
      }
      const flags = { hidden: !!old.hidden, locked: !!old.locked };
      for (const key of ["hidden", "locked"] as const) {
        const asked = changes[key];
        if (asked !== undefined && !asked !== !old[key]) {
          flags[key] = asked;
          props[key] = asked ? true : null;
        }
      }

      if (reshaped && d !== undefined) {
        const { id, z } = old;
        const shape: Shape = {
          type: "path",
          id,
          z,
          d,
          style,
          ...(transform ? { transform } : {}),
          ...(flags.hidden ? { hidden: true as const } : {}),
          ...(flags.locked ? { locked: true as const } : {}),
        };
        store.apply({ op: "put", shape });
        return cache.get(shapeWithId(id) ?? shape);
      }
      if (Object.keys(props).length > 0) store.apply({ op: "update", id: old.id, props });
      return path;
    },
    reorder(path, index) {
      if (destroyed) return false;
      const shape = shapeOf(path);
      if (!shape) return false;
      const shapes = sortedShapes(settled());
      const to = Math.max(0, Math.min(shapes.length - 1, Math.round(index) || 0));
      if (shapes[to] === shape) return true;
      const others = shapes.filter((s) => s !== shape);
      const below = others[to - 1]?.z ?? null;
      const above = others[to]?.z ?? null;
      const neighborsShareTheirZ = below !== null && below === above;
      if (neighborsShareTheirZ) {
        others.splice(to, 0, shape);
        store.apply(patchesThatNumberTheZInOrder(others));
      } else {
        store.apply({ op: "update", id: shape.id, props: { z: zBetween(below, above) } });
      }
      return true;
    },
    apply(input) {
      if (!isObj(input)) {
        throw new TypeError(
          "drawing.apply: pass an object of shapes by id (a shape, or null to remove it)",
        );
      }
      if (destroyed) return false;
      const changes: Record<ShapeId, Shape | null> = {};
      let all = true;
      for (const [id, value] of Object.entries(input)) {
        if (value === null) {
          changes[id] = null;
          continue;
        }
        const shape = plainCopyOrUndefined(value);
        if (validShape(shape) && shape.id === id) changes[id] = shape;
        else all = false;
      }
      const before = settled().shapes;
      if (dragBase) dragBase = { ...dragBase, shapes: withChanges(dragBase.shapes, changes) };
      applying = true;
      try {
        store.writeOutsideHistory(changes);
      } finally {
        applying = false;
      }
      const written = changedShapes(before, settled().shapes);
      if (Object.keys(written).length > 0) fireChange(written, true);
      return all;
    },
    selected: () => selectedPath,
    select(path) {
      if (destroyed) return false;
      const shape = path ? shapeOf(path) : null;
      if (shape === undefined || (shape && !touchable(shape))) return false;
      envSharedByEveryDragAndOverlay.select(shape?.id ?? null);
      return true;
    },
    shownShape(target) {
      const shape = typeof target === "string" ? shapeWithId(target, settled()) : shapeOf(target);
      return shape && (shapeWithId(shape.id, view()) ?? shape);
    },
    preview(shape, style = {}) {
      if (destroyed) return;
      if (shape === null) {
        if (draft.length > 0) setDraft([]);
        return;
      }
      const patch: Patch = {
        op: "put",
        shape: {
          type: "path",
          id: previewId,
          z: topZ(store.getScene()),
          d: pathData(shape, "preview"),
          style: cloneStyle(style),
        },
      };
      const checked = tryApplyPatch(store.getScene(), patch);
      if (!checked.ok) throw new ValidationError(checked.issues);
      setDraft([patch]);
    },
    cancel() {
      if (destroyed) return;
      tracker.cancel();
      if (draft.length > 0) setDraft([]);
    },
    redraw: drawNow,
    isDestroyed: () => destroyed,
    destroy() {
      if (destroyed) return;
      tracker.cancel();
      destroyed = true;
      attachedCanvases.delete(canvas);
      gestures?.destroy();
      tracker.destroy();
      unsubscribe();
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      canvas.style.touchAction = previousTouchAction;
      if (pinned) {
        canvas.style.width = pinned.width;
        canvas.style.height = pinned.height;
      }
      if (!hadStyleAttribute && canvas.getAttribute("style") === "")
        canvas.removeAttribute("style");
    },
  });

  const previousTouchAction = canvas.style.touchAction;
  const hadStyleAttribute = canvas.hasAttribute("style");
  canvas.style.touchAction = "none";
  const unsubscribe = store.onChange(() => {
    schedule();
    if (destroyed) return;
    updateSelectedPathAndFireSelect();
    if (applying) return;
    if (ending) changedWhileEnding = true;
    else fireChangeOfTheScene();
  });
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
      { ...envSharedByEveryDragAndOverlay, setDraft },
      scrollable,
    );
  }
  attachedCanvases.add(canvas);

  return drawing;
}
