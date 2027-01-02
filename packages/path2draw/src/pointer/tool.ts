import type { drawOrdered, drawShapes } from "../canvas/draw.ts";
import type { Patch, Scene, Shape, ShapeId } from "../core/index.ts";
import type { Matrix } from "../core/matrix.ts";
import type { SceneStore } from "../core/store.ts";
import type { Node } from "../filter/nodes.ts";
import type { Tool, ToSVGOptions } from "../publicInterface.ts";
import type { Arranger, Frames } from "./arrange.ts";
import type { Erasing } from "./eraser.ts";
import type { HitTester } from "./hit.ts";
import type { PathMaker } from "./points.ts";
import type { Drag, PointerSample } from "./track.ts";

export type { Tool };

/** What a tool gets when a drag starts. */
export interface ToolEnv {
  store: SceneStore;
  hit: HitTester;
  /**
   * Shows patches on top of the scene without writing them. Pass `[]` to clear.
   * The draft is cleared when the drag ends or is cancelled. A patch of a hidden or locked shape
   * is left out, unless `along` has its id: it goes along with its group. `"shown"`: the drawing
   * shows them already, as it made them itself (`arranger`).
   */
  setDraft(patches: readonly Patch[] | "shown", along?: readonly ShapeId[]): void;
  /**
   * Whether a tool may change the shape now. Under `draw` it is false for a hidden, a locked and a
   * frozen shape (`freezeShapes` of `internals.ts`). Without it, a tool takes a shape that is
   * neither hidden nor locked.
   */
  touchable?(shape: Shape): boolean;
  /** Whether the shape is frozen (`freezeShapes` of `internals.ts`), hidden and locked ones too. Without it, none is */
  held?(shape: Shape): boolean;
  /**
   * Called by `moveTool` and `editTool` with the ids the selection is to have: the picked shape,
   * the shapes a box touched, or none. Under `draw` it is `drawing.select`. Use it when you call a
   * tool function yourself (without `draw`).
   */
  select?(ids: readonly ShapeId[]): void;
  /**
   * The id of the selected shape while one shape alone is selected, or `null`. `editTool` reads
   * it to know whose points to show and to grab; without it, it selects and moves shapes but never
   * edits points.
   */
  selected?(): ShapeId | null;
  /** The ids of every selected shape, bottom to top. The tools draw one frame around them while there are several, and `moveTool` a box around each */
  selection?(): readonly ShapeId[];
  /** A `z` above those of all shapes. Without it, a tool works it out from the scene */
  topZ?(): string;
  /** Starts to erase, where the drawing does that itself. `isPart`: only what the eraser touches of a line */
  erase?(radius: number, isPart: boolean): Erasing | undefined;
  /** Works out what presses and drags do to the selected shapes, where the drawing does that itself */
  arranger?(): Arranger | undefined;
  /** As `arranger`, for the boxes around the selected shapes as they are shown */
  frames?(unitsPerCssPx: number): Frames | undefined;
  /** As `arranger`, for the path data of new shapes and the points of a path */
  paths?: PathMaker | undefined;
  /** How many drawing units one CSS pixel of the canvas covers. A tool uses it for sizes that are meant in pixels, such as a grab range. Without it, a tool takes 1 */
  unitsPerPixel?(): number;
  /** Asks for a redraw (at most one per frame), for when something the tool's `overlay` reads has changed */
  redraw?(): void;
  /** `drawing.color`, the color of a new line for a tool made without its own. Without it, a tool takes `"#000"` */
  color?(): string;
  /** `drawing.fill`, the fill color of a new shape for a tool made without its own, or `null` for no fill. Without it, a tool takes `null` */
  fill?(): string | null;
  /** `drawing.lineWidth`, the width of a new line for a tool made without its own. Without it, a tool takes 2 */
  lineWidth?(): number;
  /** The canvas of the drawing, for a tool that puts an element over it (the text field of `textTool`). Without it, such a tool does nothing */
  canvas?: HTMLCanvasElement;
  /** The matrix from drawing units to the CSS pixels of the page (client coordinates), for the view as it is now */
  toClient?(): Matrix;
  /**
   * Shows patches on top of the scene like `setDraft`, but they stay after the drag ends, until
   * it is called again with `[]`. A field over the canvas leaves out the shape it edits with it.
   */
  holdDraft?(patches: readonly Patch[]): void;
  /** Calls `end` once, when `drawing.tool` is set again or the drawing is destroyed. Returns a function that forgets it */
  onToolEnd?(end: () => void): () => void;
  /**
   * Draws every redraw with `draw` in place of `drawShapes`, until the returned function is called.
   * Meanwhile a press starts no tool, and nothing the tool shows is drawn. A drag in progress is
   * cancelled, and what a tool holds open (a text field) is ended.
   */
  playFrames?(draw: DrawFrame): () => void;
  /** What moves in the drawing, where the drawing works that out itself */
  readonly motions?: MotionsOfDrawing | undefined;
  /** The SVG that plays, where the drawing makes it itself: once, or again and again. `undefined` when nothing moves */
  readonly animatedSVG?: ((options: ToSVGOptions, loop: boolean) => string | undefined) | undefined;
  /**
   * Shows the shapes as `live` has them, until the returned function is called, while the tools go on
   * working: what they pick is what is seen. A tool with `atRest` shows the shapes as they are.
   */
  showLive?(live: LiveShapes): () => void;
  /**
   * The shape as the canvas shows it now: another one than in the scene while it moves
   * ({@link showLive}), and `undefined` for the form of a morph that is not there
   */
  seen?(shape: Shape): Shape | undefined;
}

export type DrawFrame = (
  ctx: Context,
  /** What is to be drawn, with the draft of a tool */
  scene: () => Pick<Scene, "shapes">,
  options: Parameters<typeof drawShapes>[2],
) => void;

type Context = Parameters<typeof drawShapes>[0];

export interface LiveShapes {
  draw: typeof drawOrdered;
  /** Called before each redraw with the scene that it shows */
  begin(scene: () => Scene): void;
  moves(shape: Shape): boolean;
  seen(shape: Shape): Shape;
  /** What moves now, and what did a moment ago, where a second press is still meant for */
  moments(): readonly LiveMoment[];
  paint(ctx: Context, nodes: readonly Node[], options?: Parameters<typeof drawShapes>[2]): void;
}

export interface LiveMoment {
  readonly seconds: number;
  /** The shapes that are at rest */
  readonly held: readonly ShapeId[];
}

export interface Playing {
  /** Since the start */
  readonly seconds: number;
  /** Everything starts again at the end of all that plays once */
  readonly loop: boolean;
  /** The id of a shape or a group: nothing else plays */
  readonly only?: string | undefined;
}

export interface MotionsOfDrawing {
  /** `only`: the motion of this shape or group. `held`: the shapes that are at rest */
  times(
    only?: string,
    held?: readonly ShapeId[],
  ): {
    /** Until all of the drawing that plays once has ended */
    readonly seconds: number;
    /** Something of the drawing goes on and on */
    readonly endless: boolean;
    /** The seconds of one round of what is asked for, and whether that moves */
    readonly round: number;
    readonly isMoving: boolean;
  };
  /** What is drawn at a time. `live`: what moves beside what is played */
  frame(playing: Playing, live?: LiveMoment): readonly Node[];
}

export type ToolEnvBetweenPresses = Omit<ToolEnv, "setDraft">;

/** The function inside a `Tool`. It is called when the pointer is pressed, and returns the handlers for the rest of the drag, or `null` to ignore the press. */
export type ToolFunction = (start: PointerSample, env: ToolEnv) => Drag | null;

/** What a tool may have besides its function. */
export interface ToolParts {
  /**
   * Draws what the tool shows on top of the drawing while it is the current tool, pressed or not
   * (the handles of the selected shape, for example). `draw` calls it on every redraw,
   * after the shapes and before `afterDraw`, with a context in drawing coordinates.
   *
   * @param scene Gives the scene as the canvas shows it, with the draft of a drag in progress.
   * @param env The selection and the size of a pixel, as the tool function gets them.
   */
  overlay?(
    ctx: CanvasRenderingContext2D,
    scene: () => Scene,
    env: Pick<ToolEnv, "selected" | "selection" | "unitsPerPixel" | "frames" | "paths">,
  ): void;
  /**
   * Ends the shape the tool is still building, so that the next press starts a new one
   * (`polylineTool` forgets the line it extends). It writes nothing: what was drawn is already in
   * the scene. `drawing.finishTool()` calls it. Calling it is never required. It may return
   * `false` when there was nothing to end, so that the app leaves the key to something else (the
   * Escape that closes a dialog).
   */
  finish?(): boolean | undefined;
  cursor?(sample: PointerSample, env: ToolEnvBetweenPresses): string | undefined;
  adding?: boolean;
  /** The shapes do not move while it is the current tool, because it changes them where they are ({@link ToolEnv.showLive}) */
  atRest?: boolean;
  /** The last press, for a tool that acts on the second of two in the same place */
  firstPress?: PointerSample | undefined;
}

export const MAX_COLOR_LENGTH = 200;

export function checkOptionalColor(owner: string, field: string, value: unknown): void {
  if (value === undefined) return;
  if (typeof value !== "string") throw new TypeError(`${owner}: ${field} must be a string`);
  if (value.length > MAX_COLOR_LENGTH) {
    throw new RangeError(`${owner}: ${field} must be at most ${MAX_COLOR_LENGTH} characters`);
  }
}

export function checkOptionalFillColor(owner: string, field: string, value: unknown): void {
  if (value !== null) checkOptionalColor(owner, field, value);
}

function checkNum(owner: string, field: string, value: unknown, positive: boolean): void {
  if (value === undefined) return;
  if (typeof value !== "number") throw new TypeError(`${owner}: ${field} must be a number`);
  if (!Number.isFinite(value) || (positive ? value <= 0 : value < 0)) {
    throw new RangeError(
      `${owner}: ${field} must be a finite number ${positive ? "greater than 0" : "of 0 or more"}`,
    );
  }
}

export function checkOptionalPositive(owner: string, field: string, value: unknown): void {
  checkNum(owner, field, value, true);
}

export function checkOptionalNonNegative(owner: string, field: string, value: unknown): void {
  checkNum(owner, field, value, false);
}

export function checkOptionalLineCap(owner: string, value: unknown): void {
  if (value !== undefined && value !== "butt" && value !== "round" && value !== "square") {
    throw new TypeError(`${owner}: lineCap must be "butt", "round" or "square"`);
  }
}

export function checkOptionalBoolean(owner: string, field: string, value: unknown): void {
  if (value !== undefined && typeof value !== "boolean") {
    throw new TypeError(`${owner}: ${field} must be a boolean`);
  }
}

export function checkOptionalFunction(owner: string, field: string, value: unknown): void {
  if (value !== undefined && typeof value !== "function") {
    throw new TypeError(`${owner}: ${field} must be a function`);
  }
}

export function checkOptionalNumberOrFunction(
  owner: string,
  field: string,
  value: unknown,
  positive: boolean,
): void {
  if (typeof value !== "function") checkNum(owner, field, value, positive);
}

export function resolvePositiveOption<A>(
  owner: string,
  field: string,
  option: number | ((arg: A) => number) | undefined,
  arg: A,
  fallback: number,
): number {
  const value = typeof option === "function" ? option(arg) : (option ?? fallback);
  if (typeof value !== "number") throw new TypeError(`${owner}: ${field} must be a number`);
  checkNum(owner, field, value, true);
  return value;
}

export function lineStyleOf(
  options: { strokeStyle?: string; lineWidth?: number },
  env: ToolEnv,
): { strokeStyle: string; lineWidth: number } {
  return {
    strokeStyle: options.strokeStyle ?? env.color?.() ?? "#000",
    lineWidth: options.lineWidth ?? env.lineWidth?.() ?? 2,
  };
}

export function fillStyleOf(options: { fillStyle?: string | null }, env: ToolEnv): string | null {
  return options.fillStyle === undefined ? (env.fill?.() ?? null) : options.fillStyle;
}

/** Makes a `Tool` from a function. `parts` are added to the function itself. */
export function defineTool(fn: ToolFunction, parts?: ToolParts): Tool {
  return Object.assign(fn, parts) as unknown as Tool;
}

/** The function inside a `Tool`, to call it yourself or to wrap it. It carries the `parts` the tool was defined with. */
export function toolFunction(tool: Tool): ToolFunction & ToolParts {
  return tool as unknown as ToolFunction & ToolParts;
}
