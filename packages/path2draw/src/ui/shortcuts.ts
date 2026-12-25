import { isInfinite } from "./infinite.ts";
import type { SelectionCommands } from "./selection-commands.ts";
import { type StartedEditor, stepHistory } from "./started-editor.ts";
import { findTool } from "./tools.ts";
import { ZOOM_STEP } from "./zoom-bar.ts";

const NOT_TEXT = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

export function takesText(target: EventTarget | undefined): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !NOT_TEXT.has(target.type);
  return (
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable
  );
}

const ARROWS: Record<string, readonly [number, number]> = {
  arrowleft: [-1, 0],
  arrowright: [1, 0],
  arrowup: [0, -1],
  arrowdown: [0, 1],
};

export function onTheView(target: HTMLElement | Window, origin: EventTarget | undefined): boolean {
  return (
    origin === target ||
    origin === document.body ||
    origin === document.documentElement ||
    origin instanceof HTMLCanvasElement ||
    (origin instanceof HTMLElement && origin.classList.contains("p2d-root"))
  );
}

const ZOOM_KEYS: ReadonlySet<string> = new Set(["+", "=", "-", "0"]);
const PAGE_KEYS: ReadonlySet<string> = new Set(["pageup", "pagedown", "home"]);

function matches(event: KeyboardEvent, shortcut: string): boolean {
  const parts = shortcut.toLowerCase().split("+");
  const key = parts.pop();
  return (
    event.key.toLowerCase() === key &&
    event.shiftKey === parts.includes("shift") &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  );
}

/**
 * Binds the keyboard to the editor: Ctrl or Cmd+Z undoes, Ctrl or Cmd+Shift+Z and Ctrl or Cmd+Y
 * redo, Ctrl or Cmd+D duplicates the selected shapes, Ctrl or Cmd+G groups them and Ctrl or
 * Cmd+Shift+G ungroups them, Delete and Backspace remove the selected shapes, Escape clears the selection, Ctrl or
 * Cmd+A switches to the tool `select` (or `move`) and selects every shape that can be selected
 * (nothing without either), and the `key` of a tool switches to it. With `select`, A and Enter show
 * the points of the selected shape, and Escape goes back to the whole shape first. From a part of
 * a group, Escape selects the next group around it, except with the tool `edit`. While the tool is one that builds a shape in
 * several presses (the line), Escape, and Enter on the canvas or the page, end the shape it is
 * building (Escape then does not clear the selection). `+` or `=`, `-` and `0` zoom in, zoom out
 * and put the view back where it starts (`zoom: false` leaves them out). With shapes selected, `]`
 * and `[` make them 1.1 times bigger or smaller around the center of the box around them, and the
 * arrow keys move them 1 drawing unit (10 with Shift), each as one undo step; with nothing
 * selected the arrow keys scroll the view while it shows part of the drawing.
 * The arrow keys work only while the focus is on the target itself, the canvas or the page, not in
 * a list or a group of buttons. Keys do nothing while a text field, a select or an editable element
 * has the focus (a radio button or a button of the parts does not count), and while the editor is
 * disabled. `undo: false` leaves out the keys of Undo and Redo, and Delete and Escape work only
 * when the editor has a tool that selects. Returns a function that unbinds them.
 *
 * The keys are heard on `target`, which gets them while it or an element inside it has the focus.
 * Put it on the element of your editor so that the keys of the rest of the page stay as they are.
 */
export function bindShortcuts(
  editor: StartedEditor,
  target: HTMLElement | Window,
  withSelection: (run: (commands: SelectionCommands) => void) => void,
  /** Scrolls the view for an arrow key, or for a page key. False when the key is left to the page */
  scroll: (key: string, arrow: readonly [number, number] | undefined, far: boolean) => boolean,
  options: {
    undo?: boolean;
    zoom?: boolean;
    onlyZooms?: () => boolean;
  } = {},
): () => void {
  const { undo = true, zoom = true, onlyZooms = () => false } = options;
  const selects = editor.tools.some((t) => t.selects);
  const onKeyDown = (event: Event) => {
    if (!(event instanceof KeyboardEvent)) return;
    if (event.defaultPrevented || event.isComposing || editor.disabled) return;
    const origin = event.composedPath()[0];
    if (takesText(origin)) return;
    const { drawing } = editor;
    const key = event.key.toLowerCase();
    const selected = selects ? drawing.selection.ids : [];
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
    const zooms = zoom && plain && ZOOM_KEYS.has(key);
    if (onlyZooms() && !zooms) return;
    const onView = onTheView(target, origin);
    const arrow = plain && onView ? ARROWS[key] : undefined;
    const onThePageAroundTheEditor =
      origin !== target && (origin === document.body || origin === document.documentElement);
    const pageKey =
      plain &&
      !event.shiftKey &&
      onView &&
      !onThePageAroundTheEditor &&
      PAGE_KEYS.has(key) &&
      isInfinite(drawing);
    const finishes = plain && (key === "escape" || (key === "enter" && onView));
    if (finishes && drawing.finishTool()) {
      event.preventDefault();
      return;
    }
    const { points } = editor;
    const editsPoints = plain && !event.shiftKey && key === "a";
    if (
      points && drawing.active
        ? finishes || editsPoints
        : finishes && (key === "escape" ? points?.leave() : points?.enter())
    ) {
      event.preventDefault();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && key === "a") {
      if (!findTool(editor.tools, "move")) return;
      editor.setTool("move");
      drawing.select(drawing.shapes.map((shape) => shape.id));
    } else if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === "z" || key === "y")) {
      if (!undo) return;
      stepHistory(editor, key === "y" || event.shiftKey ? "redo" : "undo");
    } else if (
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !event.shiftKey &&
      key === "d"
    ) {
      if (selected.length === 0) return;
      withSelection((commands) => commands.duplicate());
    } else if ((event.ctrlKey || event.metaKey) && !event.altKey && key === "g") {
      if (selected.length === 0) return;
      const hasNoGroupToUndo = event.shiftKey && selected.length < 2;
      if (!drawing.active && !hasNoGroupToUndo) {
        drawing[event.shiftKey ? "ungroup" : "group"](selected);
      }
    } else if ((key === "delete" || key === "backspace") && selected.length > 0) {
      drawing.remove(selected);
    } else if (key === "escape" && selected.length > 0) {
      withSelection((commands) => commands.leave());
    } else if (plain && selected.length > 0 && (key === "[" || key === "]")) {
      withSelection((commands) => commands.resize(key === "]"));
    } else if (arrow && selected.length > 0) {
      withSelection((commands) => commands.nudge(arrow, event.shiftKey));
    } else if (pageKey || arrow) {
      if (!scroll(key, arrow, event.shiftKey)) return;
    } else if (zooms) {
      if (key === "0") drawing.changeCanvas({ reset: true });
      else {
        const factor = key === "-" ? 1 / ZOOM_STEP : ZOOM_STEP;
        drawing.changeCanvas({ zoom: drawing.view.zoom * factor });
      }
    } else {
      const tool = editor.tools.find((t) => t.key && matches(event, t.key));
      if (tool) editor.setTool(tool.id);
      else if (editsPoints && findTool(editor.tools, "edit")?.id === "select") {
        editor.setTool("edit");
        editor.points?.enter();
      } else return;
    }
    event.preventDefault();
  };
  target.addEventListener("keydown", onKeyDown);
  return () => target.removeEventListener("keydown", onKeyDown);
}
