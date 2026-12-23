import type { Drawing } from "../index.ts";
import { nudgeStep } from "./dots.ts";
import { type Editor, stepHistory } from "./editor.ts";
import { selectionWithHiddenAndLocked, selectOuterGroup } from "./groups.ts";
import { isInfinite } from "./infinite.ts";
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

const RESIZE_STEP = 1.1;
const SMALLEST_SIDE = 4;
const NUDGE = 1;
const NUDGE_FAR = 10;
const PAN = 50;
const PAN_FAR = 200;

const ARROWS: Record<string, readonly [number, number]> = {
  arrowleft: [-1, 0],
  arrowright: [1, 0],
  arrowup: [0, -1],
  arrowdown: [0, 1],
};

function transformSelection(drawing: Drawing, dx: number, dy: number, factor = 1): void {
  const { bounds: box } = drawing.selection;
  if (!box || drawing.active) return;
  if (factor < 1 && Math.max(box.width, box.height) * factor < SMALLEST_SIDE) return;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const move = new DOMMatrix().translate(dx, dy).translate(x, y).scale(factor).translate(-x, -y);
  drawing.update(
    selectionWithHiddenAndLocked(drawing).map(({ id }) => ({ id, transformBy: move })),
  );
}

export function onTheView(target: HTMLElement | Window, origin: EventTarget | undefined): boolean {
  return (
    origin === target ||
    origin === document.body ||
    origin === document.documentElement ||
    origin instanceof HTMLCanvasElement ||
    (origin instanceof HTMLElement && origin.classList.contains("p2d-root"))
  );
}

const A_ROUNDING_ERROR_NOT_A_SCROLL_CSS_PX = 0.01;
export const PAGE_KEYS_SCROLL_THIS_SHARE_OF_THE_VIEW = 0.9;

export function unitsPerPixelOf(drawing: Drawing, canvas: HTMLCanvasElement): number {
  const box = canvas.getBoundingClientRect();
  if (!(box.width > 0)) return 0;
  const from = drawing.pointOf({ clientX: box.left, clientY: box.top });
  const to = drawing.pointOf({ clientX: box.right, clientY: box.bottom });
  return (to.x - from.x) / box.width;
}

const ZOOM_KEYS: ReadonlySet<string> = new Set(["+", "=", "-", "0"]);
const PAGE_KEYS: ReadonlySet<string> = new Set(["pageup", "pagedown", "home"]);

function pageKeyOnAnInfiniteCanvas(drawing: Drawing, viewHeight: number, key: string): void {
  if (key === "home") {
    drawing.changeCanvas({ reset: true });
    return;
  }
  const page = PAGE_KEYS_SCROLL_THIS_SHARE_OF_THE_VIEW * viewHeight;
  drawing.changeCanvas({ scrollBy: { x: 0, y: key === "pageup" ? -page : page } });
}

export function scrollOnPaper(
  drawing: Drawing,
  canvas: HTMLCanvasElement,
  dx: number,
  dy: number,
): boolean {
  const box = canvas.getBoundingClientRect();
  const from = drawing.pointOf({ clientX: box.left, clientY: box.top });
  const to = drawing.pointOf({ clientX: box.right, clientY: box.bottom });
  const step = (axis: "x" | "y", size: number, pixels: number, by: number): number => {
    if (!Number.isFinite(size)) return by;
    const shown = to[axis] - from[axis];
    if (!(shown > 0 && pixels > 0)) return 0;
    const slack = size - shown;
    const paperIsShorterThanTheView = slack < 0;
    const [firstOnThePaper, lastOnThePaper] = paperIsShorterThanTheView
      ? [slack / 2, slack / 2]
      : [0, slack];
    const start = from[axis];
    const fromTheMarginOnlyTowardsThePaper = {
      lo: Math.min(start, firstOnThePaper),
      hi: Math.max(start, lastOnThePaper),
    };
    const unitsPerPixel = shown / pixels;
    const next = Math.max(
      fromTheMarginOnlyTowardsThePaper.lo,
      Math.min(fromTheMarginOnlyTowardsThePaper.hi, start + by * unitsPerPixel),
    );
    const moved = (next - start) / unitsPerPixel;
    return Math.abs(moved) < A_ROUNDING_ERROR_NOT_A_SCROLL_CSS_PX ? 0 : moved;
  };
  const x = step("x", drawing.width, box.width, dx);
  const y = step("y", drawing.height, box.height, dy);
  if (!x && !y) return false;
  let moved = false;
  const stop = drawing.onChange((change) => {
    if (change.view) moved = true;
  });
  try {
    drawing.changeCanvas({ scrollBy: { x, y } });
  } finally {
    stop();
  }
  return moved;
}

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
 * selected the arrow keys scroll the view of `canvas` while it shows part of the drawing.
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
  editor: Editor,
  target: HTMLElement | Window,
  canvas: HTMLCanvasElement,
  duplicate: () => void,
  options: {
    undo?: boolean;
    zoom?: boolean;
    viewHeight?: () => number;
    onlyZooms?: () => boolean;
  } = {},
): () => void {
  const {
    undo = true,
    zoom = true,
    viewHeight = () => canvas.getBoundingClientRect().height,
    onlyZooms = () => false,
  } = options;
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
      duplicate();
    } else if ((event.ctrlKey || event.metaKey) && !event.altKey && key === "g") {
      if (selected.length === 0) return;
      const hasNoGroupToUndo = event.shiftKey && selected.length < 2;
      if (!drawing.active && !hasNoGroupToUndo) {
        drawing[event.shiftKey ? "ungroup" : "group"](selected);
      }
    } else if ((key === "delete" || key === "backspace") && selected.length > 0) {
      drawing.remove(selected);
    } else if (key === "escape" && selected.length > 0) {
      if (editor.tool === "edit" || !selectOuterGroup(drawing)) drawing.select([]);
    } else if (plain && selected.length > 0 && (key === "[" || key === "]")) {
      transformSelection(drawing, 0, 0, key === "]" ? RESIZE_STEP : 1 / RESIZE_STEP);
    } else if (arrow && selected.length > 0) {
      const one = isInfinite(drawing) ? nudgeStep(unitsPerPixelOf(drawing, canvas)) : NUDGE;
      const step = event.shiftKey ? NUDGE_FAR * one : one;
      transformSelection(drawing, arrow[0] * step, arrow[1] * step);
    } else if (pageKey) {
      pageKeyOnAnInfiniteCanvas(drawing, viewHeight(), key);
    } else if (arrow) {
      const step = event.shiftKey ? PAN_FAR : PAN;
      const moved = scrollOnPaper(drawing, canvas, arrow[0] * step, arrow[1] * step);
      if (!moved && drawing.view.zoom <= 1) return;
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
