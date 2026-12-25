import type { Drawing, DrawingChange, Tool } from "../index.ts";
import { onFreeze, onWrite, toolEnvOf } from "../pointer/internals.ts";
import { onArrival } from "../pointer/late-tool.ts";
import { type PointEditing, pointEditingOf } from "../pointer/point-editing.ts";
import type { Labels } from "../publicInterface.ts";
import { type FirstLabels, resolveFirstLabels } from "./first-labels.ts";
import { findTool, type ToolContext, type ToolDef } from "./tools.ts";

/**
 * A color or a width with the name the parts show for it.
 */
export interface Choice<T> {
  /** The color or the width itself. */
  readonly value: T;
  /** Its name, which screen readers read and tooltips show. */
  readonly label: string;
}

/**
 * The options of {@link startEditor}.
 */
export interface EditorOptions {
  /** The tools, in the order of the toolbar. Only the tools listed here are in your bundle. */
  tools: readonly ToolDef[];
  /** The colors to pick from. The default is black, red, orange, green and blue. */
  colors?: readonly (string | Choice<string>)[];
  /** The line widths to pick from. The default is 2, 5 and 12 (thin, medium and thick). */
  widths?: readonly (number | Choice<number>)[];
  /** The id of the first tool. The default is the first tool. */
  tool?: string;
  /** The first color. The default is the first color. */
  color?: string;
  /** The first fill color, or `null` for no fill. The default is `null`. */
  fill?: string | null;
  /** The first width. The default is the width in the middle of the list. */
  width?: number;
  /** The language of the words: `"en"` (the default) or `"ja"`. */
  lang?: "en" | "ja";
  /** The words to change, over those of `lang`. */
  labels?: Partial<Labels>;
}

/**
 * The state the parts share: the tool, the color and the width, and the rules that tie them to a
 * drawing. It makes no DOM. This is what the app starts with; `editor.ts` adds the words and the
 * changes of the color and the width that only the parts that load later use.
 */
export interface StartedEditor extends EventTarget {
  /** The drawing the editor works on. */
  readonly drawing: Drawing;
  /** The tools, in the order of the toolbar. */
  readonly tools: readonly ToolDef[];
  /** The colors to pick from. */
  readonly colors: readonly Choice<string>[];
  /** The line widths to pick from. */
  readonly widths: readonly Choice<number>[];
  /** The words of the parts. */
  readonly labels: FirstLabels;
  /** The id of the current tool. */
  readonly tool: string;
  readonly points: PointEditing | undefined;
  readonly adding: boolean | undefined;
  setAdding(adding: boolean): void;
  /** The current color. */
  readonly color: string;
  /** The current fill color, or `null` for no fill. */
  readonly fill: string | null;
  /** The current line width. */
  readonly width: number;
  /**
   * True stops drawing (the drawing has no tool) and disables every part. While it is true,
   * `setTool` does nothing.
   */
  disabled: boolean;
  /** Switches to the tool with this id. Switching to a tool that does not select clears the selection. */
  setTool(id: string): void;
  /** Switches to the tool of `pick` if the current tool does not paint, and tells the listeners. */
  usePainter(pick: () => ToolDef | undefined): void;
  /** Tells the listeners that the editor changed. */
  changed(): void;
  readonly destroyed: boolean;
  /**
   * Calls the listener now, and after every change of the editor, and of the shapes or the
   * selection of the drawing. Returns a function that stops it.
   */
  watch(listener: () => void): () => void;
  /** Stops every `watch`. The drawing stays as it is: it belongs to the code that made it. */
  destroy(): void;
  /** `"change"` fires after the tool, the color, the width or `disabled` changed. */
  addEventListener(
    type: "change",
    listener: (event: Event) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  /** Any other event. */
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void;
  /** Removes a `"change"` listener. */
  removeEventListener(
    type: "change",
    listener: (event: Event) => void,
    options?: boolean | EventListenerOptions,
  ): void;
  /** Any other event. */
  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ): void;
}

const unnamed = <T>(value: T): Choice<T> => ({ value, label: "" });

/** The colors of an app that names none. `editor.ts` gives them their names, which only the panel shows. */
export const DEFAULT_COLORS = ["#1f2328", "#e03131", "#f08c00", "#2f9e44", "#1c7ed6"].map(unnamed);
/** The widths of an app that names none, like {@link DEFAULT_COLORS} */
export const DEFAULT_WIDTHS = [2, 5, 12].map(unnamed);

/** The event of an editor whose tool was pressed and did not load */
export const NOT_LOADED = "notloaded";

const MOUSE_REACH = 8;
const FINGER_REACH = 16;
const reach = (event: PointerEvent) => (event.pointerType === "touch" ? FINGER_REACH : MOUSE_REACH);

const isChoice = <T>(c: T | Choice<T>): c is Choice<T> => typeof c === "object" && c !== null;

const choices = <T>(list: readonly (T | Choice<T>)[]): Choice<T>[] =>
  list.map((c) => (isChoice(c) ? c : { value: c, label: String(c) }));

const addingPartOf = (tool: Tool): { adding?: boolean } => tool as { adding?: boolean };

class DrawingEditor extends EventTarget implements StartedEditor {
  readonly drawing: Drawing;
  readonly tools: readonly ToolDef[];
  readonly colors: readonly Choice<string>[];
  readonly widths: readonly Choice<number>[];
  readonly labels: FirstLabels;
  destroyed = false;
  #tool: ToolDef;
  #disabled = false;
  readonly #watchers = new Map<() => void, () => void>();
  #heard = 0;
  #entersPointsOnArrival = false;

  constructor(drawing: Drawing, options: EditorOptions) {
    super();
    this.drawing = drawing;
    this.tools = [...options.tools];
    const first = this.tools[0];
    if (!first) throw new TypeError("mountDrawingApp: `tools` has no tool");
    const ids = new Set(this.tools.map((t) => t.id));
    if (ids.size !== this.tools.length) {
      throw new TypeError("mountDrawingApp: two tools have the same id");
    }
    this.labels = resolveFirstLabels(options.lang, options.labels);
    this.colors = options.colors ? choices(options.colors) : DEFAULT_COLORS;
    this.widths = options.widths ? choices(options.widths) : DEFAULT_WIDTHS;
    this.#tool = this.#find(options.tool ?? first.id);
    drawing.color = options.color ?? this.colors[0]?.value ?? "#1f2328";
    drawing.fill = options.fill ?? null;
    drawing.lineWidth =
      options.width ?? this.widths[Math.floor((this.widths.length - 1) / 2)]?.value ?? 5;
    this.#makeTool();
    this.watch(() => {
      this.points?.settle();
      if (drawing.selection.ids.length === 0) this.setAdding(false);
    });
  }

  get tool(): string {
    return this.#tool.id;
  }

  get points(): PointEditing | undefined {
    const { tool } = this.drawing;
    return tool ? pointEditingOf.get(tool) : undefined;
  }

  get adding(): boolean | undefined {
    const { tool } = this.drawing;
    return tool ? addingPartOf(tool).adding : undefined;
  }

  setAdding(adding: boolean): void {
    const { tool, selection } = this.drawing;
    if (!tool || this.adding === undefined || this.adding === adding) return;
    if (adding && selection.ids.length === 0) return;
    addingPartOf(tool).adding = adding;
    this.changed();
  }

  get color(): string {
    return this.drawing.color;
  }

  get fill(): string | null {
    return this.drawing.fill;
  }

  get width(): number {
    return this.drawing.lineWidth;
  }

  get disabled(): boolean {
    return this.#disabled;
  }

  set disabled(value: boolean) {
    if (this.destroyed || value === this.#disabled) return;
    this.#disabled = value;
    if (value) this.drawing.tool = null;
    else this.#makeTool();
    this.changed();
  }

  setTool(id: string): void {
    if (this.destroyed || this.#disabled) return;
    const next = this.#find(id);
    const { drawing } = this;
    const pointsOfSelect = id === "edit" && next.id !== id;
    this.#entersPointsOnArrival = pointsOfSelect;
    if (next !== this.#tool) {
      this.#tool = next;
      this.#makeTool();
      if (!next.selects) drawing.select([]);
      this.changed();
    } else if (!pointsOfSelect && !drawing.active) this.points?.leave();
    if (pointsOfSelect && !drawing.active) this.points?.enter(false);
  }

  usePainter(pick: () => ToolDef | undefined): void {
    const painter = this.#tool.paints ? undefined : pick();
    if (painter) {
      this.#tool = painter;
      this.#makeTool();
    }
    this.changed();
  }

  watch(listener: () => void): () => void {
    const call = () => {
      this.#heard++;
      listener();
    };
    this.addEventListener("change", call);
    const onShapesOrSelection = (change: DrawingChange) => {
      if (change.selection || Object.keys(change.shapes).length > 0) call();
    };
    const stopDrawing = onSettled(this.drawing, onShapesOrSelection);
    const stopWrites = onWrite(this.drawing, onShapesOrSelection);
    const stopFreezes = onFreeze(this.drawing, call);
    const stop = () => {
      this.removeEventListener("change", call);
      stopDrawing();
      stopWrites();
      stopFreezes();
      this.#watchers.delete(call);
    };
    this.#watchers.set(call, stop);
    call();
    return stop;
  }

  stepHistory(step: "undo" | "redo"): void {
    const { drawing } = this;
    const { canUndo, canRedo } = drawing;
    const heard = this.#heard;
    drawing[step]();
    const buttonsMoved = drawing.canUndo !== canUndo || drawing.canRedo !== canRedo;
    const nobodyTold = this.#heard === heard;
    if (nobodyTold && buttonsMoved) for (const call of [...this.#watchers.keys()]) call();
  }

  destroy(): void {
    this.destroyed = true;
    for (const stop of [...this.#watchers.values()]) stop();
  }

  #find(id: string): ToolDef {
    const tool = findTool(this.tools, id);
    if (!tool) throw new TypeError(`mountDrawingApp: no tool has the id "${id}"`);
    return tool;
  }

  #makeTool(): void {
    if (this.#disabled) return;
    const context: ToolContext = { reach, labels: this.labels };
    const tool = this.#tool.make(context);
    if (addingPartOf(tool).adding) addingPartOf(tool).adding = false;
    this.#connectPoints(tool);
    onArrival(tool, {
      isInUse: () => !this.destroyed && this.drawing.tool === tool,
      arrived: () => {
        this.#connectPoints(tool);
        if (this.#entersPointsOnArrival) this.points?.enter(false);
        this.drawing.redraw();
        this.changed();
      },
      failed: () => this.dispatchEvent(new Event(NOT_LOADED)),
    });
    this.drawing.tool = tool;
  }

  #connectPoints(tool: Tool): void {
    pointEditingOf.get(tool)?.connect(
      () => toolEnvOf(this.drawing),
      () => this.changed(),
    );
  }

  changed(): void {
    this.dispatchEvent(new Event("change"));
  }
}

export function onSettled(drawing: Drawing, listener: (change: DrawingChange) => void): () => void {
  return drawing.onChange((change) =>
    listener(drawing.active ? { ...change, shapes: {} } : change),
  );
}

export function stepHistory(editor: StartedEditor, step: "undo" | "redo"): void {
  if (editor instanceof DrawingEditor) editor.stepHistory(step);
  else editor.drawing[step]();
}

/**
 * Makes an editor for a drawing of path2draw, and gives the drawing the first tool.
 */
export function startEditor(drawing: Drawing, options: EditorOptions): StartedEditor {
  return new DrawingEditor(drawing, options);
}
