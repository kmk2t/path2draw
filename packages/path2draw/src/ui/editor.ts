import type { Drawing, PathStyle, ShapeData } from "../index.ts";
import { sameColor } from "./color.ts";
import { type Labels, resolveLabels } from "./labels.ts";
import {
  type Choice,
  DEFAULT_COLORS,
  DEFAULT_WIDTHS,
  type EditorOptions,
  type StartedEditor,
  startEditor,
} from "./started-editor.ts";

export { type Choice, onSettled, stepHistory } from "./started-editor.ts";

/** The editor with every word, and with what changes the color and the width. */
export interface Editor extends StartedEditor {
  readonly labels: Labels;
  /**
   * The colors picked last that are not in `colors`, the newest first: at most six, none twice.
   * A color is added when `setColor` or `setFill` gets it, unless the call is `live`. It lasts as
   * long as the editor.
   */
  readonly recentColors: readonly string[];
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
}

const RECENT_COLORS = 6;

const COLOR_NAMES = ["black", "red", "orange", "green", "blue"] as const;
const WIDTH_NAMES = ["thin", "medium", "thick"] as const;

const named = <T>(
  list: readonly Choice<T>[],
  names: readonly (keyof Labels)[],
  labels: Labels,
): Choice<T>[] => list.map(({ value }, i) => ({ value, label: labels[names[i] as keyof Labels] }));

/**
 * Adds to an editor what only the parts that load later use. It stays the same object, so the
 * parts that are there already see the changes.
 */
export function completeEditor(
  editor: StartedEditor,
  { lang, labels }: Pick<EditorOptions, "lang" | "labels">,
): Editor {
  const { drawing, colors, widths, tools } = editor;
  const isOff = () => editor.destroyed || editor.disabled;

  const remember = (color: string, options?: { readonly live?: boolean }): void => {
    if (isOff() || options?.live || colors.some((c) => sameColor(c.value, color))) return;
    const rest = complete.recentColors.filter((c) => !sameColor(c, color));
    complete.recentColors = [color, ...rest].slice(0, RECENT_COLORS);
    editor.changed();
  };
  const setStyle = (
    style: (shape: ShapeData) => PathStyle | null,
    setCurrent: () => void,
    pickPainter = () => tools.find((t) => t.paints),
  ): void => {
    if (isOff()) return;
    const { shapes } = drawing.selection;
    if (shapes.length > 0) {
      const items = shapes.flatMap((shape) => {
        const next = style(shape);
        return next ? [{ id: shape.id, style: next }] : [];
      });
      if (items.length > 0) drawing.update(items);
      return;
    }
    setCurrent();
    editor.usePainter(pickPainter);
  };

  const words = Object.assign(editor.labels, resolveLabels(lang, labels));
  const complete: StartedEditor &
    Pick<Editor, "labels" | "setColor" | "setFill" | "setWidth"> & {
      recentColors: readonly string[];
    } = Object.assign(editor, {
    labels: words,
    colors: colors === DEFAULT_COLORS ? named(colors, COLOR_NAMES, words) : colors,
    widths: widths === DEFAULT_WIDTHS ? named(widths, WIDTH_NAMES, words) : widths,
    recentColors: [] as readonly string[],
    setColor(color: string, options?: { readonly live?: boolean }) {
      setStyle(
        (shape) =>
          shape.image ? null : shape.text ? { fillStyle: color } : { strokeStyle: color },
        () => {
          drawing.color = color;
        },
      );
      remember(color, options);
    },
    setFill(fill: string | null, options?: { readonly live?: boolean }) {
      setStyle(
        (shape) =>
          shape.image || (shape.text && fill === null) ? null : { fillStyle: fill ?? undefined },
        () => {
          drawing.fill = fill;
        },
        () =>
          tools.find(
            (t) => t.paints && (t.id === "rect" || t.id === "roundRect" || t.id === "ellipse"),
          ) ?? tools.find((t) => t.paints),
      );
      if (fill !== null) remember(fill, options);
    },
    setWidth(width: number) {
      setStyle(
        (shape) => (shape.text || shape.image ? null : { lineWidth: width }),
        () => {
          drawing.lineWidth = width;
        },
      );
    },
  });
  return complete;
}

/** Makes an editor for a drawing with everything at once. */
export const createEditor = (drawing: Drawing, options: EditorOptions): Editor =>
  completeEditor(startEditor(drawing, options), options);
