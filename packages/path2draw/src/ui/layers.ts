import type { Drawing, ShapeData, ShapeImage } from "../index.ts";
import { fillTextLines, frozenShapes } from "../pointer/internals.ts";
import { el } from "./color-control.ts";
import { type Box, drawnBox } from "./drawn.ts";
import type { Editor } from "./editor.ts";
import { isInfinite } from "./infinite.ts";
import { makeInspector } from "./inspector.ts";
import type { Labels } from "./labels.ts";
import { activeElementOf } from "./popup.ts";
import { createSvgIcon, type SvgChild } from "./svg.ts";
import type { Part } from "./toolbar.ts";

/**
 * The options of {@link mountLayers}.
 */
export interface LayersOptions {
  /** False leaves out the small picture of each shape. The default is true. */
  thumbnails?: boolean;
  /** Adds a close button to the title when the list opens as a sheet. It is called when the button is pressed. */
  onClose?: () => void;
  /**
   * False leaves out the details of the selected shape under the list (its colors, its width, its
   * opacity, its dash, line ends, corners and fill rule, and its path data; the size and the font
   * of a text). The default is true.
   */
  inspector?: boolean;
  customColor?: boolean;
}

type Kind = "pen" | "line" | "text" | "image" | "shapeRect" | "ellipse" | "shape";

const thumbPaths = new WeakMap<ShapeData, Path2D>();

const pathOf = (shape: ShapeData): Path2D => {
  const kept = thumbPaths.get(shape);
  if (kept) return kept;
  const path = new Path2D(shape.d);
  thumbPaths.set(shape, path);
  return path;
};

const BY_COMMANDS: Partial<Record<string, Kind>> = {
  MLLLZ: "shapeRect",
  MLALALALAZ: "shapeRect",
  MAAZ: "ellipse",
  Ml: "pen",
};

const kindOfShape = ({ d, text, image }: ShapeData): Kind => {
  if (text) return "text";
  if (image) return "image";
  const commands = d.replace(/[^a-z]/gi, "");
  return /^M[cC]+$/.test(commands)
    ? "pen"
    : (BY_COMMANDS[commands] ?? (/^M(L+|ll+)$/.test(commands) ? "line" : "shape"));
};

function namesOf(labels: Labels, shapes: readonly ShapeData[]): string[] {
  const all = shapes.map(kindOfShape);
  const seen: Partial<Record<Kind, number>> = {};
  return all.map((kind) => {
    seen[kind] = (seen[kind] ?? 0) + 1;
    return all.indexOf(kind) === all.lastIndexOf(kind)
      ? labels[kind]
      : `${labels[kind]} ${seen[kind]}`;
  });
}

interface Row {
  readonly id: string;
  readonly element: HTMLLIElement;
  readonly name: HTMLElement;
  readonly hide: HTMLButtonElement;
  readonly hideIcon: HTMLElement;
  readonly lock: HTMLButtonElement;
  readonly lockIcon: HTMLElement;
  readonly remove: HTMLButtonElement;
  readonly thumb: HTMLCanvasElement | null;
  painted: string;
}

interface Drag {
  readonly row: Row;
  readonly scroller: HTMLElement;
  readonly pointerId: number;
  readonly startY: number;
  readonly startScroll: number;
  y: number;
  target: number;
  frame: number;
}

const THUMB = 32;
const EDGE = 24;
const SCROLL_STEP = 8;

const GRIP: readonly SvgChild[] = [
  ["path", { d: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01", "stroke-width": "3" }],
];
const EYE: readonly SvgChild[] = [
  "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z",
  ["circle", { cx: "12", cy: "12", r: "3" }],
];
const EYE_OFF: readonly SvgChild[] = [
  "m3 3 18 18M10.6 5.1Q11.3 5 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 4M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2",
];
const LOCKED: readonly SvgChild[] = [
  ["rect", { x: "5", y: "11", width: "14", height: "10", rx: "2" }],
  "M8 11V7a4 4 0 0 1 8 0v4",
];
const UNLOCKED: readonly SvgChild[] = [
  ["rect", { x: "5", y: "11", width: "14", height: "10", rx: "2" }],
  "M8 11V7a4 4 0 0 1 7.7-1.5",
];
const TRASH: readonly SvgChild[] = ["M4 7h16M10 3h4M6 7l1 13h10l1-13"];
const CLOSE: readonly SvgChild[] = ["M6 6l12 12M18 6 6 18"];

let lists = 0;

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (all, key: string) =>
    Object.hasOwn(values, key) ? String(values[key]) : all,
  );

function setAttr(element: Element, name: string, value: string | null): void {
  if (element.getAttribute(name) === value) return;
  if (value === null) element.removeAttribute(name);
  else element.setAttribute(name, value);
}

function partShownBy(drawing: Drawing): Box {
  return isInfinite(drawing)
    ? drawnBox(drawing.shapes)
    : { x: 0, y: 0, width: drawing.width, height: drawing.height };
}

function paint(
  canvas: HTMLCanvasElement,
  shape: ShapeData,
  part: Box,
  pictureOf: (image: ShapeImage) => CanvasImageSource | undefined,
): void {
  const { style, text, image } = shape;
  const matrix = new DOMMatrix(shape.transform?.slice());
  const size = Math.round(THUMB * (globalThis.devicePixelRatio || 1));
  if (canvas.width !== size) {
    canvas.width = size;
    canvas.height = size;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, size, size);
  const scale = Math.min(size / part.width, size / part.height);
  const x = (size - part.width * scale) / 2;
  const y = (size - part.height * scale) / 2;
  ctx.fillStyle = "#fff";
  ctx.fillRect(x, y, part.width * scale, part.height * scale);
  ctx.setTransform(scale, 0, 0, scale, x - part.x * scale, y - part.y * scale);
  ctx.beginPath();
  ctx.rect(part.x, part.y, part.width, part.height);
  ctx.clip();
  ctx.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
  ctx.globalAlpha = style.globalAlpha ?? 1;
  if (image) {
    const picture = pictureOf(image);
    if (picture) ctx.drawImage(picture, 0, 0, image.width, image.height);
  } else if (text) {
    if (style.fillStyle !== undefined) {
      ctx.fillStyle = style.fillStyle;
      fillTextLines(ctx, text);
    }
  } else if (style.fillStyle !== undefined) {
    ctx.fillStyle = style.fillStyle;
    ctx.fill(pathOf(shape), style.fillRule ?? "nonzero");
  }
  if (style.strokeStyle !== undefined && !text && !image) {
    ctx.strokeStyle = style.strokeStyle;
    ctx.lineWidth = Math.max(style.lineWidth ?? 1, 1.5 / scale);
    ctx.lineCap = style.lineCap ?? "butt";
    ctx.lineJoin = style.lineJoin ?? "miter";
    ctx.miterLimit = style.miterLimit ?? 10;
    ctx.setLineDash([...(style.lineDash ?? [])]);
    ctx.lineDashOffset = style.lineDashOffset ?? 0;
    ctx.stroke(pathOf(shape));
  }
  ctx.restore();
}

/**
 * Adds the list of shapes to the container, top (front) first, like the layers of a design tool.
 * A row has a handle to drag it, a small picture of the shape, its name (its kind, "Pen",
 * "Line", "Text", "Rectangle" or "Shape", with a number counted from the bottom when there are several of the kind), and buttons that hide, lock and delete the shape. Pressing a row selects its shape
 * (a hidden or locked shape cannot be selected). In the list, ↑ and ↓ move the focus, Alt+↑ and
 * Alt+↓ move the shape, Enter and Space select it, Delete removes it, H hides or shows it and L
 * locks or unlocks it. Each change is one step of the history. Under the list, the details of the
 * selected shape change its colors, its width, its opacity, its dash, line ends, corners and fill
 * rule, and its path data, and the size and the font of a text.
 */
export function mountLayers(
  container: HTMLElement,
  editor: Editor,
  options: LayersOptions = {},
): Part {
  const { thumbnails = true, onClose, inspector: details = true, customColor = true } = options;
  const { drawing, labels } = editor;
  const id = `p2d-layers-${++lists}`;

  const element = el("div", "p2d-root p2d-layers");

  const button = (action: string, children: readonly SvgChild[], name: string) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "p2d-button p2d-layer-button";
    b.dataset.action = action;
    b.setAttribute("aria-label", name);
    b.title = name;
    b.tabIndex = -1;
    const icon = el("span", "p2d-icon");
    icon.append(createSvgIcon(...children));
    b.append(icon);
    return { button: b, icon };
  };

  const head = el("div", "p2d-layers-head");
  const title = el("div", "p2d-layers-title");
  title.id = id;
  title.textContent = labels.layers;
  head.append(title);
  if (onClose) {
    const { button: close } = button("close", CLOSE, labels.close);
    close.className = "p2d-button p2d-layers-close";
    close.tabIndex = 0;
    close.addEventListener("click", onClose);
    head.append(close);
  }

  const body = el("div", "p2d-layers-body");
  const list = el("ul", "p2d-layer-list");
  list.setAttribute("role", "list");
  list.setAttribute("aria-labelledby", id);
  const drop = el("div", "p2d-layer-drop");
  drop.hidden = true;
  const empty = el("p", "p2d-layers-empty");
  empty.textContent = labels.noShapes;
  body.append(list, drop, empty);

  const status = el("div", "p2d-visually-hidden");
  status.setAttribute("aria-live", "polite");

  const inspector = details ? makeInspector(editor, customColor) : null;
  element.append(head, body, status, ...(inspector ? [inspector.element] : []));

  const rows = new Map<string, Row>();
  const decoded = new Map<string, HTMLImageElement>();
  const imageIds = new WeakMap<ShapeImage, number>();
  let gone = false;
  let imagesSeen = 0;
  const imageIdOf = (image: ShapeImage): number => {
    let id = imageIds.get(image);
    if (id === undefined) {
      id = ++imagesSeen;
      imageIds.set(image, id);
    }
    return id;
  };
  const pictureOf = (image: ShapeImage): CanvasImageSource | undefined => {
    let picture = decoded.get(image.src);
    if (!picture) {
      const made = new Image();
      picture = made;
      made.src = image.src;
      decoded.set(image.src, made);
      made.decode().then(
        () => {
          if (gone) return;
          for (const row of rows.values()) row.painted = "";
          sync();
        },
        () => {},
      );
    }
    return picture.complete && picture.naturalWidth > 0 ? picture : undefined;
  };
  const byElement = new WeakMap<Element, Row>();
  let order: Row[] = [];
  let roving: string | null = null;
  let drag: Drag | null = null;

  const makeRow = (id: string): Row => {
    const li = el("li", "p2d-layer-row");
    li.tabIndex = -1;
    const grip = el("span", "p2d-layer-grip");
    grip.append(createSvgIcon(...GRIP));
    let thumb: HTMLCanvasElement | null = null;
    if (thumbnails) {
      thumb = document.createElement("canvas");
      thumb.className = "p2d-layer-thumb";
      thumb.setAttribute("aria-hidden", "true");
    }
    const name = el("span", "p2d-layer-name");
    const hide = button("hide", EYE, labels.hide);
    const lock = button("lock", UNLOCKED, labels.lock);
    const remove = button("delete", TRASH, labels.delete);
    const row: Row = {
      id,
      element: li,
      name,
      hide: hide.button,
      hideIcon: hide.icon,
      lock: lock.button,
      lockIcon: lock.icon,
      remove: remove.button,
      thumb,
      painted: "",
    };
    li.append(grip, ...(thumb ? [thumb] : []), name, row.hide, row.lock, row.remove);
    rows.set(id, row);
    byElement.set(li, row);
    return row;
  };

  const stopped = (row: Row): boolean => editor.disabled || frozenShapes(drawing).has(row.id);

  const rowOf = (target: EventTarget | null): Row | undefined => {
    const li = target instanceof Element ? target.closest(".p2d-layer-row") : null;
    return li && list.contains(li) ? byElement.get(li) : undefined;
  };

  const updateRow = (row: Row, text: string, shape: ShapeData, part: Box) => {
    const { element: li } = row;
    if (row.name.textContent !== text) row.name.textContent = text;
    setAttr(li, "aria-label", text);
    setAttr(li, "aria-current", drawing.selection.ids.includes(row.id) ? "true" : null);

    const flags = { hidden: !!shape.hidden, locked: !!shape.locked };
    if (setPressed(row.hide, flags.hidden)) {
      row.hide.title = flags.hidden ? labels.show : labels.hide;
      row.hideIcon.replaceChildren(createSvgIcon(...(flags.hidden ? EYE_OFF : EYE)));
    }
    if (setPressed(row.lock, flags.locked)) {
      row.lock.title = flags.locked ? labels.unlock : labels.lock;
      row.lockIcon.replaceChildren(createSvgIcon(...(flags.locked ? LOCKED : UNLOCKED)));
    }
    setAttr(li, "data-hidden", flags.hidden ? "true" : null);
    setAttr(li, "data-locked", flags.locked ? "true" : null);
    setAttr(li, "data-frozen", frozenShapes(drawing).has(row.id) ? "true" : null);
    const off = stopped(row);
    for (const b of [row.hide, row.lock, row.remove]) {
      if (b.disabled !== off) b.disabled = off;
    }

    if (row.thumb) {
      const { style, d, text, image } = shape;
      const key = `${globalThis.devicePixelRatio}|${part.x},${part.y},${part.width},${part.height}|${shape.transform ?? ""}|${JSON.stringify(style)}|${d}|${text ? JSON.stringify(text) : ""}|${image ? imageIdOf(image) : ""}`;
      if (key !== row.painted) {
        row.painted = key;
        paint(row.thumb, shape, part, pictureOf);
      }
    }
  };

  const setPressed = (b: HTMLButtonElement, pressed: boolean): boolean => {
    const value = String(pressed);
    if (b.getAttribute("aria-pressed") === value) return false;
    b.setAttribute("aria-pressed", value);
    return true;
  };

  const updateRoving = () => {
    if (roving === null || !rows.has(roving)) {
      const [selected] = drawing.selection.ids;
      roving = selected && rows.has(selected) ? selected : (order[0]?.id ?? null);
    }
    for (const row of order) {
      const tab = row.id === roving ? 0 : -1;
      if (row.element.tabIndex !== tab) row.element.tabIndex = tab;
      for (const b of [row.hide, row.lock, row.remove]) if (b.tabIndex !== tab) b.tabIndex = tab;
    }
  };

  const sync = () => {
    const active = activeElementOf(list);
    const hadFocus = active !== null && list.contains(active);
    const focusedIndex = hadFocus ? order.indexOf(rowOf(active) as Row) : -1;

    const { shapes } = drawing;
    if (decoded.size > 0) {
      const used = new Set(shapes.map((shape) => shape.image?.src));
      for (const src of decoded.keys()) if (!used.has(src)) decoded.delete(src);
    }
    const texts = namesOf(labels, shapes);
    const part = thumbnails ? partShownBy(drawing) : { x: 0, y: 0, width: 1, height: 1 };
    const next: Row[] = [];
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];
      const text = texts[i];
      if (!shape || text === undefined) continue;
      const row = rows.get(shape.id) ?? makeRow(shape.id);
      updateRow(row, text, shape, part);
      next.push(row);
    }
    const kept = new Set(next);
    for (const row of order) {
      if (kept.has(row)) continue;
      row.element.remove();
      rows.delete(row.id);
    }
    let child = list.firstElementChild;
    for (const row of next) {
      if (row.element === child) child = child.nextElementSibling;
      else list.insertBefore(row.element, child);
    }
    order = next;

    if (drag && !rows.has(drag.row.id)) finishDrag(false);
    if (roving !== null && !rows.has(roving)) {
      const neighbor =
        focusedIndex >= 0 ? order[Math.min(focusedIndex, order.length - 1)] : undefined;
      roving = neighbor?.id ?? null;
    }
    updateRoving();

    list.hidden = order.length === 0;
    empty.hidden = order.length > 0;
    element.toggleAttribute("data-disabled", editor.disabled);
    if (editor.disabled) element.tabIndex = 0;
    else element.removeAttribute("tabindex");
    const { ids } = drawing.selection;
    const selected = ids.length === 1 ? ids[0] : undefined;
    inspector?.update((selected && rows.get(selected)?.name.textContent) || "");

    const onAButtonOfARowThatWasJustFrozen = !editor.disabled && !!active?.matches(":disabled");
    if (hadFocus && (activeElementOf(list) !== active || onAButtonOfARowThatWasJustFrozen)) {
      if (
        active instanceof HTMLElement &&
        active.isConnected &&
        list.contains(active) &&
        !onAButtonOfARowThatWasJustFrozen
      ) {
        active.focus();
      } else if (roving) {
        rows.get(roving)?.element.focus();
      }
    }
  };

  const move = (row: Row, index: number) => {
    const name = row.name.textContent ?? "";
    const { shapes } = drawing;
    const at = shapes.findIndex((shape) => shape.id === row.id);
    if (at < 0) return;
    const others = shapes.filter((shape) => shape.id !== row.id);
    const to = Math.max(0, Math.min(others.length, Math.round(index) || 0));
    if (to !== at) {
      const below = others[to - 1];
      const above = others[to] as ShapeData;
      drawing.update([{ id: row.id, z: below ? { above: below.id } : { below: above.id } }]);
    }
    const count = shapes.length;
    status.textContent = fill(labels.moved, { name, position: count - index, count });
  };

  const toggle = (row: Row, flag: "hidden" | "locked") => {
    const [shape] = drawing.getByIds([row.id]);
    if (shape) drawing.update([{ id: row.id, [flag]: !shape[flag] }]);
  };

  const act = (row: Row, action: string | undefined) => {
    if (action === "hide") toggle(row, "hidden");
    else if (action === "lock") toggle(row, "locked");
    else if (action === "delete") drawing.remove([row.id]);
  };

  let pressedWithoutShift: string | undefined;
  const choose = (row: Row, keys: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => {
    const { ids } = drawing.selection;
    const stillSelected = pressedWithoutShift !== undefined && ids.includes(pressedWithoutShift);
    const rangeStart = stillSelected ? pressedWithoutShift : ids.at(-1);
    const from = order.findIndex((r) => r.id === rangeStart);
    if (keys.shiftKey && from >= 0) {
      const to = order.indexOf(row);
      const [lo, hi] = from < to ? [from, to] : [to, from];
      drawing.select(order.slice(lo, hi + 1).map((r) => r.id));
      return;
    }
    if (keys.ctrlKey || keys.metaKey) {
      drawing.select(ids.includes(row.id) ? ids.filter((id) => id !== row.id) : [...ids, row.id]);
    } else {
      drawing.select([row.id]);
    }
    pressedWithoutShift = row.id;
  };

  list.addEventListener("click", (event) => {
    const row = rowOf(event.target);
    if (!row || stopped(row) || !(event.target instanceof Element)) return;
    const b = event.target.closest("button");
    if (b) act(row, b.dataset.action);
    else if (!event.target.closest(".p2d-layer-grip")) choose(row, event);
  });

  list.addEventListener("focusin", (event) => {
    const row = rowOf(event.target);
    if (!row || row.id === roving) return;
    roving = row.id;
    updateRoving();
  });

  list.addEventListener("keydown", (event) => {
    const row = rowOf(event.target);
    if (!row || event.target !== row.element || event.isComposing || event.defaultPrevented) return;
    const key = event.key;
    const selects = key === "Enter" || key === " ";
    if ((event.ctrlKey || event.metaKey) && !selects) return;
    const at = order.indexOf(row);
    const index = drawing.shapes.length - 1 - at;
    const focus = (i: number) => order[i]?.element.focus();
    if (key === "ArrowUp" || key === "ArrowDown") {
      const down = key === "ArrowDown";
      if (!event.altKey) focus(at + (down ? 1 : -1));
      else if (!stopped(row)) move(row, index + (down ? -1 : 1));
    } else if (event.altKey) {
      return;
    } else if (key === "Home" || key === "End") {
      focus(key === "Home" ? 0 : order.length - 1);
    } else if (stopped(row)) {
      return;
    } else if (selects) {
      choose(row, event);
    } else if (key === "Delete" || key === "Backspace") {
      drawing.remove([row.id]);
    } else if (key === "h" || key === "H") {
      toggle(row, "hidden");
    } else if (key === "l" || key === "L") {
      toggle(row, "locked");
    } else {
      return;
    }
    event.preventDefault();
  });

  const target = (y: number, dragged: Row): number => {
    let t = 0;
    for (const row of order) {
      if (row === dragged) continue;
      const r = row.element.getBoundingClientRect();
      if (y > r.top + r.height / 2) t++;
    }
    return t;
  };

  const showDrop = (d: Drag) => {
    const from = order.indexOf(d.row);
    if (d.target === from) {
      drop.hidden = true;
      return;
    }
    const others = order.filter((row) => row !== d.row);
    const base = body.getBoundingClientRect().top;
    const before = others[d.target];
    const after = others[d.target - 1];
    const y = before
      ? before.element.getBoundingClientRect().top
      : (after?.element.getBoundingClientRect().bottom ?? base);
    drop.style.top = `${y - base}px`;
    drop.hidden = false;
  };

  const follow = () => {
    const d = drag;
    if (!d) return;
    d.frame = 0;
    const { scroller } = d;
    const box = scroller.getBoundingClientRect();
    const scrollBefore = scroller.scrollTop;
    if (d.y < box.top + EDGE) scroller.scrollTop -= SCROLL_STEP;
    else if (d.y > box.bottom - EDGE) scroller.scrollTop += SCROLL_STEP;
    const dy = d.y - d.startY + (scroller.scrollTop - d.startScroll);
    d.row.element.style.transform = `translateY(${dy}px)`;
    d.target = target(d.y, d.row);
    showDrop(d);
    if (scroller.scrollTop !== scrollBefore) d.frame = requestAnimationFrame(follow);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag.y = event.clientY;
    if (drag.frame) cancelAnimationFrame(drag.frame);
    follow();
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag.y = event.clientY;
    drag.target = target(drag.y, drag.row);
    finishDrag(true);
  };

  const onPointerCancel = (event: PointerEvent) => {
    if (drag && event.pointerId === drag.pointerId) finishDrag(false);
  };

  const onDragKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    finishDrag(false);
  };

  function finishDrag(commit: boolean): void {
    const d = drag;
    if (!d) return;
    drag = null;
    if (d.frame) cancelAnimationFrame(d.frame);
    removeEventListener("pointermove", onPointerMove);
    removeEventListener("pointerup", onPointerUp);
    removeEventListener("pointercancel", onPointerCancel);
    removeEventListener("keydown", onDragKey, true);
    d.row.element.style.transform = "";
    d.row.element.removeAttribute("data-dragging");
    element.removeAttribute("data-dragging");
    drop.hidden = true;
    const from = order.indexOf(d.row);
    if (commit && from >= 0 && d.target !== from && !stopped(d.row)) {
      move(d.row, order.length - 1 - d.target);
    }
  }

  list.addEventListener("pointerdown", (event) => {
    const grip = event.target instanceof Element ? event.target.closest(".p2d-layer-grip") : null;
    const row = rowOf(grip);
    if (!grip || !row || drag || stopped(row) || event.button !== 0) return;
    event.preventDefault();
    try {
      grip.setPointerCapture(event.pointerId);
    } catch {}
    const scroller = getComputedStyle(list).overflowY === "visible" ? element : list;
    drag = {
      row,
      scroller,
      pointerId: event.pointerId,
      startY: event.clientY,
      startScroll: scroller.scrollTop,
      y: event.clientY,
      target: order.indexOf(row),
      frame: 0,
    };
    row.element.setAttribute("data-dragging", "true");
    element.setAttribute("data-dragging", "true");
    addEventListener("pointermove", onPointerMove);
    addEventListener("pointerup", onPointerUp);
    addEventListener("pointercancel", onPointerCancel);
    addEventListener("keydown", onDragKey, true);
  });

  const stop = editor.watch(sync);
  container.append(element);
  return {
    element,
    destroy() {
      gone = true;
      decoded.clear();
      finishDrag(false);
      stop();
      inspector?.destroy();
      element.remove();
    },
  };
}
