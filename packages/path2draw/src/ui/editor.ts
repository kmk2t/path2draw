import type { Drawing, DrawingChange, PathStyle, ShapeData } from "../index.ts";
import { onFreeze, onWrite, toolEnvOf } from "../pointer/internals.ts";
import { addingPartOf, type PointEditing, pointEditingOf } from "../pointer/select.ts";
import { sameColor } from "./color.ts";
import { type Labels, resolveLabels } from "./labels.ts";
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
 * The options of {@link createEditor}.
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
 * drawing. It makes no DOM, so your own buttons can call it too.
 */
export interface Editor extends EventTarget {
  /** The drawing the editor works on. */
  readonly drawing: Drawing;
  /** The tools, in the order of the toolbar. */
  readonly tools: readonly ToolDef[];
  /** The colors to pick from. */
  readonly colors: readonly Choice<string>[];
  /** The line widths to pick from. */
  readonly widths: readonly Choice<number>[];
  /** The words of the parts. */
  readonly labels: Labels;
  /** The id of the current tool. */
  readonly tool: string;
  readonly points: PointEditing | undefined;
  /**
   * Whether a press adds a shape to the selection or takes it out, as with Shift. `undefined` when
   * the current tool cannot. It goes back to `false` when nothing is selected, when the points of
   * a shape show, and with another tool.
   */
  readonly adding: boolean | undefined;
  /** Sets `adding`. It does nothing with a tool that cannot add, or with nothing selected. */
  setAdding(adding: boolean): void;
  /** The current color. */
  readonly color: string;
  /** The current fill color, or `null` for no fill. */
  readonly fill: string | null;
  /** The current line width. */
  readonly width: number;
  /**
   * The colors picked last that are not in `colors`, the newest first: at most six, none twice.
   * A color is added when `setColor` or `setFill` gets it, unless the call is `live`. It lasts as
   * long as the editor.
   */
  readonly recentColors: readonly string[];
  /**
   * True stops drawing (the drawing has no tool) and disables every part. While it is true,
   * `setTool`, `setColor`, `setFill` and `setWidth` do nothing.
   */
  disabled: boolean;
  /** Switches to the tool with this id. Switching to a tool that does not select clears the selection. */
  setTool(id: string): void;
  /**
   * Changes the color of the selected shape if there is one (the current color stays; a text takes it as its fill). Otherwise
   * changes the current color, and switches to the first tool that paints if the current tool does not.
   * `live: true` is for a color that still changes (a slider that is dragged): it is applied, but
   * not added to `recentColors`.
   */
  setColor(color: string, options?: { readonly live?: boolean }): void;
  /**
   * Like `setColor`, for the fill color. `null` means no fill. While a shape is selected, the fill
   * of the shape changes (one step of Undo) and `editor.fill` does not. Otherwise it changes the
   * current fill, and switches to a shape tool if the current tool does not paint. `live` is the
   * same as in `setColor`.
   */
  setFill(fill: string | null, options?: { readonly live?: boolean }): void;
  /** Like `setColor`, for the line width. */
  setWidth(width: number): void;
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

const defaultColors = (labels: Labels): Choice<string>[] => [
  { value: "#1f2328", label: labels.black },
  { value: "#e03131", label: labels.red },
  { value: "#f08c00", label: labels.orange },
  { value: "#2f9e44", label: labels.green },
  { value: "#1c7ed6", label: labels.blue },
];

const defaultWidths = (labels: Labels): Choice<number>[] => [
  { value: 2, label: labels.thin },
  { value: 5, label: labels.medium },
  { value: 12, label: labels.thick },
];

const RECENT_COLORS = 6;
const MOUSE_REACH = 8;
const FINGER_REACH = 16;
const reach = (event: PointerEvent) => (event.pointerType === "touch" ? FINGER_REACH : MOUSE_REACH);

const isChoice = <T>(c: T | Choice<T>): c is Choice<T> => typeof c === "object" && c !== null;

const choices = <T>(list: readonly (T | Choice<T>)[]): Choice<T>[] =>
  list.map((c) => (isChoice(c) ? c : { value: c, label: String(c) }));

class DrawingEditor extends EventTarget implements Editor {
  readonly drawing: Drawing;
  readonly tools: readonly ToolDef[];
  readonly colors: readonly Choice<string>[];
  readonly widths: readonly Choice<number>[];
  readonly labels: Labels;
  #tool: ToolDef;
  #disabled = false;
  #destroyed = false;
  #recent: readonly string[] = [];
  readonly #watchers = new Map<() => void, () => void>();
  #heard = 0;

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
    this.labels = resolveLabels(options.lang, options.labels);
    this.colors = choices(options.colors ?? defaultColors(this.labels));
    this.widths = choices(options.widths ?? defaultWidths(this.labels));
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
    return tool ? pointEditingOf(tool) : undefined;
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
    this.#changed();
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

  get recentColors(): readonly string[] {
    return this.#recent;
  }

  get disabled(): boolean {
    return this.#disabled;
  }

  set disabled(value: boolean) {
    if (this.#destroyed || value === this.#disabled) return;
    this.#disabled = value;
    if (value) this.drawing.tool = null;
    else this.#makeTool();
    this.#changed();
  }

  setTool(id: string): void {
    if (this.#destroyed || this.#disabled) return;
    const next = this.#find(id);
    const { drawing } = this;
    const pointsOfSelect = id === "edit" && next.id !== id;
    if (next !== this.#tool) {
      this.#tool = next;
      this.#makeTool();
      if (!next.selects) drawing.select([]);
      this.#changed();
    } else if (!pointsOfSelect && !drawing.active) this.points?.leave();
    if (pointsOfSelect && !drawing.active) this.points?.enter(false);
  }

  setColor(color: string, options?: { readonly live?: boolean }): void {
    this.#setStyle(
      (shape) => (shape.image ? null : shape.text ? { fillStyle: color } : { strokeStyle: color }),
      () => {
        this.drawing.color = color;
      },
    );
    this.#remember(color, options);
  }

  setFill(fill: string | null, options?: { readonly live?: boolean }): void {
    this.#setStyle(
      (shape) =>
        shape.image || (shape.text && fill === null) ? null : { fillStyle: fill ?? undefined },
      () => {
        this.drawing.fill = fill;
      },
      () =>
        this.tools.find(
          (t) => t.paints && (t.id === "rect" || t.id === "roundRect" || t.id === "ellipse"),
        ) ?? this.tools.find((t) => t.paints),
    );
    if (fill !== null) this.#remember(fill, options);
  }

  setWidth(width: number): void {
    this.#setStyle(
      (shape) => (shape.text || shape.image ? null : { lineWidth: width }),
      () => {
        this.drawing.lineWidth = width;
      },
    );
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
    this.#destroyed = true;
    for (const stop of [...this.#watchers.values()]) stop();
  }

  #remember(color: string, options?: { readonly live?: boolean }): void {
    if (
      this.#destroyed ||
      this.#disabled ||
      options?.live ||
      this.colors.some((c) => sameColor(c.value, color))
    ) {
      return;
    }
    const rest = this.#recent.filter((c) => !sameColor(c, color));
    this.#recent = [color, ...rest].slice(0, RECENT_COLORS);
    this.#changed();
  }

  #setStyle(
    style: PathStyle | ((shape: ShapeData) => PathStyle | null),
    setCurrent: () => void,
    pickPainter = () => this.tools.find((t) => t.paints),
  ): void {
    if (this.#destroyed || this.#disabled) return;
    const { shapes } = this.drawing.selection;
    if (shapes.length > 0) {
      const items = shapes.flatMap((shape) => {
        const next = typeof style === "function" ? style(shape) : style;
        return next ? [{ id: shape.id, style: next }] : [];
      });
      if (items.length > 0) this.drawing.update(items);
      return;
    }
    setCurrent();
    const painter = this.#tool.paints ? undefined : pickPainter();
    if (painter) {
      this.#tool = painter;
      this.#makeTool();
    }
    this.#changed();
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
    pointEditingOf(tool)?.connect(
      () => toolEnvOf(this.drawing),
      () => this.#changed(),
    );
    this.drawing.tool = tool;
  }

  #changed(): void {
    this.dispatchEvent(new Event("change"));
  }
}

export function onSettled(drawing: Drawing, listener: (change: DrawingChange) => void): () => void {
  return drawing.onChange((change) =>
    listener(drawing.active ? { ...change, shapes: {} } : change),
  );
}

export function stepHistory(editor: Editor, step: "undo" | "redo"): void {
  if (editor instanceof DrawingEditor) editor.stepHistory(step);
  else editor.drawing[step]();
}

/**
 * Makes an editor for a drawing of path2draw, and gives the drawing the first tool.
 */
export function createEditor(drawing: Drawing, options: EditorOptions): Editor {
  return new DrawingEditor(drawing, options);
}
