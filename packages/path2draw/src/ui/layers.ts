import type { Drawing, ShapeData, ShapeImage } from "../index.ts";
import {
  fillTextLines,
  frozenShapes,
  type Groups,
  groupsOf,
  pathsOf,
} from "../pointer/internals.ts";
import { el } from "./color-control.ts";
import { type Box, drawnBox, inkBox } from "./drawn.ts";
import type { Editor } from "./editor.ts";
import { isInfinite } from "./infinite.ts";
import { makeInspector } from "./inspector.ts";
import type { Labels } from "./labels.ts";
import type { Playback } from "./playback.ts";
import { activeElementOf } from "./popup.ts";
import { makeSettingsTabs, type SettingsTabs } from "./settings-tabs.ts";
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
  onOpenSettings?: () => void;
  /**
   * False leaves out the details of the selected shape under the list (its colors, its width, its
   * opacity, its dash, line ends, corners and fill rule, and its path data; the size and the font
   * of a text). The default is true.
   */
  inspector?: boolean;
  customColor?: boolean;
  playback?: Playback | undefined;
}

export interface Layers extends Part {
  readonly settings: SettingsTabs | undefined;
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

interface Item {
  readonly key: string;
  readonly shapes: ShapeData[];
  readonly items?: Item[];
}

function shownPaths(groups: Groups<ShapeData>, shape: ShapeData): string[] {
  const paths = pathsOf(shape);
  return paths.filter((path, i) => {
    const size = groups.get(path)?.length ?? 0;
    return size > 1 && size !== groups.get(paths[i - 1] ?? "")?.length;
  });
}

function treeOf(shapes: readonly ShapeData[], groups: Groups<ShapeData>): Item[] {
  const top: Item[] = [];
  const made = new Map<string, Item[]>();
  for (const shape of [...shapes].reverse()) {
    let around = top;
    for (const path of shownPaths(groups, shape)) {
      let items = made.get(path);
      if (!items) {
        items = [];
        made.set(path, items);
        around.push({ key: `/${path}`, shapes: groups.get(path) as ShapeData[], items });
      }
      around = items;
    }
    around.push({ key: shape.id, shapes: [shape] });
  }
  return top;
}

const selectable = (shape: ShapeData): boolean => !shape.hidden && !shape.locked;

const pickOf = (row: Row): string[] =>
  row.childList ? row.shapes.filter(selectable).map((shape) => shape.id) : [row.key];

const isPicked = (row: Row, ids: readonly string[]): boolean => {
  const own = pickOf(row);
  return own.length > 0 && own.every((id) => ids.includes(id));
};

interface Row {
  readonly key: string;
  shapes: readonly ShapeData[];
  parent: Row | undefined;
  readonly childList: HTMLUListElement | null;
  readonly expander: HTMLButtonElement | null;
  readonly buttons: readonly HTMLButtonElement[];
  readonly element: HTMLLIElement;
  readonly name: HTMLElement;
  readonly hide: HTMLButtonElement;
  readonly hideIcon: HTMLElement;
  readonly lock: HTMLButtonElement;
  readonly lockIcon: HTMLElement;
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
const CHEVRON: readonly SvgChild[] = ["m9 6 6 6-6 6"];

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

/**
 * What the little picture of a row shows: its shapes with a little room around them, so that a
 * small shape or a text is not a dot at the scale of the page. Nothing for shapes with no ink.
 */
function roomAround(shapes: readonly ShapeData[]): Box | null {
  const ROOM = 0.12;
  const ink = inkBox(shapes);
  const side = ink ? Math.max(ink.width, ink.height) : 0;
  if (!ink || !(side > 0)) return null;
  const size = side * (1 + 2 * ROOM);
  return {
    x: ink.x + (ink.width - size) / 2,
    y: ink.y + (ink.height - size) / 2,
    width: size,
    height: size,
  };
}

function paint(
  canvas: HTMLCanvasElement,
  shapes: readonly ShapeData[],
  part: Box,
  pictureOf: (image: ShapeImage) => CanvasImageSource | undefined,
): void {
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
  for (const shape of shapes) {
    ctx.save();
    paintShape(ctx, shape, scale, pictureOf);
    ctx.restore();
  }
  ctx.restore();
}

function paintShape(
  ctx: CanvasRenderingContext2D,
  shape: ShapeData,
  scale: number,
  pictureOf: (image: ShapeImage) => CanvasImageSource | undefined,
): void {
  const { style, text, image } = shape;
  const matrix = new DOMMatrix(shape.transform?.slice());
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
 *
 * A group is one row, closed at first, whose button or → shows the rows of its shapes, and ←
 * closes it. The row of a group selects, hides, locks, deletes and moves all its shapes. A row
 * moves only among the rows of the same group.
 */
export function mountLayers(
  container: HTMLElement,
  editor: Editor,
  options: LayersOptions = {},
): Layers {
  const {
    thumbnails = true,
    onClose,
    onOpenSettings,
    inspector: details = true,
    customColor = true,
    playback,
  } = options;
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
  const closeButton = (close: () => void) => {
    const { button: b } = button("close", CLOSE, labels.close);
    b.className = "p2d-button p2d-layers-close";
    b.tabIndex = 0;
    b.addEventListener("click", close);
    return b;
  };
  if (onClose) head.append(closeButton(onClose));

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

  const inspector = details ? makeInspector(editor, customColor, playback) : null;
  const settings =
    inspector && onClose
      ? makeSettingsTabs(inspector, labels, closeButton(onClose), onClose)
      : undefined;
  const openSettings = el("button", "p2d-open-settings");
  openSettings.type = "button";
  openSettings.append(labels.selectionSettings, createSvgIcon(...CHEVRON));
  openSettings.addEventListener("click", () => onOpenSettings?.());

  let scrollBeforeDisabled: (readonly [part: HTMLElement, top: number])[] = [];
  const keepTheDetailsInPlaceAsOneScroller = () => {
    const details = inspector?.element;
    scrollBeforeDisabled = [body, list, ...(details ? [details] : [])].map(
      (e) => [e, e.scrollTop] as const,
    );
    const topOfDetails = () =>
      details ? details.getBoundingClientRect().top - details.scrollTop : 0;
    const before = topOfDetails();
    element.toggleAttribute("data-disabled", true);
    element.scrollTop += topOfDetails() - before;
  };
  element.append(head, body, status);
  if (settings) element.append(openSettings, settings.panel);
  else if (inspector) element.append(inspector.element);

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
  const open = new Set<string>();
  let selected = "";
  let lastChildList = 0;
  let roving: string | null = null;
  let drag: Drag | null = null;

  const makeRow = (key: string, group: boolean): Row => {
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
    const buttons = [hide.button, lock.button, remove.button];
    let expander: HTMLButtonElement | null = null;
    let childList: HTMLUListElement | null = null;
    if (group) {
      expander = button("expand", CHEVRON, labels.expand).button;
      expander.classList.add("p2d-layer-expander");
      childList = el("ul", "p2d-layer-children");
      childList.id = `${id}-group-${++lastChildList}`;
      childList.setAttribute("role", "list");
      expander.setAttribute("aria-controls", childList.id);
    }
    const row: Row = {
      key,
      shapes: [],
      parent: undefined,
      childList,
      expander,
      buttons: expander ? [expander, ...buttons] : buttons,
      element: li,
      name,
      hide: hide.button,
      hideIcon: hide.icon,
      lock: lock.button,
      lockIcon: lock.icon,
      thumb,
      painted: "",
    };
    const parts = [
      grip,
      ...(expander ? [expander] : []),
      ...(thumb ? [thumb] : []),
      name,
      ...buttons,
    ];
    if (childList) {
      const line = el("div", "p2d-layer-line");
      line.append(...parts);
      li.setAttribute("data-group", "true");
      li.append(line, childList);
    } else {
      li.append(...parts);
    }
    rows.set(key, row);
    byElement.set(li, row);
    return row;
  };

  const isFrozen = (row: Row): boolean => {
    const frozen = frozenShapes(drawing);
    return row.shapes.some((shape) => frozen.has(shape.id));
  };

  const stopped = (row: Row): boolean => editor.disabled || isFrozen(row);

  const rowOf = (target: EventTarget | null): Row | undefined => {
    const li = target instanceof Element ? target.closest(".p2d-layer-row") : null;
    return li && list.contains(li) ? byElement.get(li) : undefined;
  };

  const keyOf = (shape: ShapeData, part: Box): string => {
    const { style, d, text, image } = shape;
    return `${globalThis.devicePixelRatio}|${part.x},${part.y},${part.width},${part.height}|${shape.transform ?? ""}|${JSON.stringify(style)}|${d}|${text ? JSON.stringify(text) : ""}|${image ? imageIdOf(image) : ""}`;
  };

  const updateRow = (row: Row, text: string, part: Box) => {
    const { element: li, shapes } = row;
    if (row.name.textContent !== text) row.name.textContent = text;
    setAttr(li, "aria-label", text);
    setAttr(li, "aria-current", isPicked(row, drawing.selection.ids) ? "true" : null);

    const flags = {
      hidden: shapes.every((shape) => shape.hidden),
      locked: shapes.every((shape) => shape.locked),
    };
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
    setAttr(li, "data-frozen", isFrozen(row) ? "true" : null);
    const off = stopped(row);
    for (const b of row.buttons) {
      if (b !== row.expander && b.disabled !== off) b.disabled = off;
    }

    if (row.expander) {
      const expanded = open.has(row.key);
      const label = expanded ? labels.collapse : labels.expand;
      setAttr(row.expander, "aria-expanded", String(expanded));
      setAttr(row.expander, "aria-label", label);
      setAttr(row.expander, "title", label);
      if (row.childList) row.childList.hidden = !expanded;
    }

    if (row.thumb) {
      const key = shapes.map((shape) => keyOf(shape, part)).join("\n");
      if (key !== row.painted) {
        row.painted = key;
        paint(row.thumb, shapes, roomAround(shapes) ?? part, pictureOf);
      }
    }
  };

  const setPressed = (b: HTMLButtonElement, pressed: boolean): boolean => {
    const value = String(pressed);
    if (b.getAttribute("aria-pressed") === value) return false;
    b.setAttribute("aria-pressed", value);
    return true;
  };

  const rowShowing = (shapeId: string | undefined): Row | undefined =>
    shapeId === undefined
      ? undefined
      : (rows.get(shapeId) ??
        order.findLast((row) => row.shapes.some((shape) => shape.id === shapeId)));

  const updateRoving = () => {
    if (roving === null || !rows.has(roving)) {
      roving = (rowShowing(drawing.selection.ids[0]) ?? order[0])?.key ?? null;
    }
    for (const row of order) {
      const tab = row.key === roving ? 0 : -1;
      if (row.element.tabIndex !== tab) row.element.tabIndex = tab;
      for (const b of row.buttons) if (b.tabIndex !== tab) b.tabIndex = tab;
    }
  };

  const reveal = (shapes: readonly ShapeData[], groups: Groups<ShapeData>) => {
    const ids = new Set(drawing.selection.ids);
    const now = [...ids].join();
    if (now === selected) return;
    selected = now;
    for (const shape of shapes) {
      if (!ids.has(shape.id)) continue;
      for (const path of shownPaths(groups, shape)) {
        const whole = groups.get(path)?.every((s) => !selectable(s) || ids.has(s.id));
        if (!whole) open.add(`/${path}`);
      }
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
    const groups = groupsOf(shapes);
    reveal(shapes, groups);
    const names = new Map<string, string>();
    for (const [i, text] of namesOf(labels, shapes).entries()) {
      names.set((shapes[i] as ShapeData).id, text);
    }
    const shown = [...new Set(shapes.flatMap((shape) => shownPaths(groups, shape)))];
    for (const [i, path] of shown.entries()) {
      names.set(`/${path}`, shown.length > 1 ? `${labels.group} ${i + 1}` : labels.group);
    }
    const part = thumbnails ? partShownBy(drawing) : { x: 0, y: 0, width: 1, height: 1 };
    const next: Row[] = [];
    const placed: [HTMLUListElement, Row[]][] = [];
    const build = (items: readonly Item[], into: HTMLUListElement, parent: Row | undefined) => {
      const own: Row[] = [];
      placed.push([into, own]);
      for (const item of items) {
        const row = rows.get(item.key) ?? makeRow(item.key, !!item.items);
        row.shapes = item.shapes;
        row.parent = parent;
        updateRow(row, names.get(item.key) as string, part);
        own.push(row);
        next.push(row);
        if (row.childList) build(open.has(row.key) ? (item.items ?? []) : [], row.childList, row);
      }
    };
    build(treeOf(shapes, groups), list, undefined);
    const kept = new Set(next);
    const before = order;
    for (const row of order) {
      if (kept.has(row)) continue;
      row.element.remove();
      rows.delete(row.key);
    }
    for (const [into, own] of placed) {
      let child = into.firstElementChild;
      for (const row of own) {
        if (row.element === child) child = child.nextElementSibling;
        else into.insertBefore(row.element, child);
      }
    }
    order = next;

    if (drag && !rows.has(drag.row.key)) finishDrag(false);
    if (roving !== null && !rows.has(roving)) {
      // the next one down that is still there, else the next one up
      const neighbor =
        focusedIndex >= 0
          ? (before.slice(focusedIndex + 1).find((row) => kept.has(row)) ??
            before.slice(0, focusedIndex).findLast((row) => kept.has(row)))
          : undefined;
      roving = neighbor?.key ?? null;
    }
    updateRoving();

    list.hidden = order.length === 0;
    empty.hidden = order.length > 0;
    const wasDisabled = element.hasAttribute("data-disabled");
    if (editor.disabled && !wasDisabled) keepTheDetailsInPlaceAsOneScroller();
    if (editor.disabled) element.tabIndex = 0;
    else element.removeAttribute("tabindex");
    element.toggleAttribute("data-disabled", editor.disabled);
    const { ids } = drawing.selection;
    const only = ids.length === 1 ? ids[0] : undefined;
    inspector?.update((only && names.get(only)) || "");
    openSettings.hidden = ids.length === 0;
    openSettings.disabled = editor.disabled;
    settings?.sync(editor.disabled);
    if (wasDisabled && !editor.disabled) {
      for (const [part, top] of scrollBeforeDisabled) part.scrollTop = top;
    }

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

  const sameLevel = (row: Row): Row[] => order.filter((other) => other.parent === row.parent);

  const move = (row: Row, place: number) => {
    const name = row.name.textContent ?? "";
    const level = sameLevel(row);
    const others = level.filter((other) => other !== row);
    const to = Math.max(0, Math.min(others.length, Math.round(place) || 0));
    if (to !== level.indexOf(row)) {
      const own = row.shapes.map((shape) => shape.id);
      const below = others[to]?.shapes.at(-1)?.id;
      if (below) {
        drawing.update(own.map((id, i) => ({ id, z: { above: own[i - 1] ?? below } })));
      } else {
        const above = others[to - 1]?.shapes[0]?.id as string;
        own.reverse();
        drawing.update(own.map((id, i) => ({ id, z: { below: own[i - 1] ?? above } })));
      }
    }
    status.textContent = fill(labels.moved, { name, position: to + 1, count: level.length });
  };

  const toggle = (row: Row, flag: "hidden" | "locked") => {
    const value = !row.shapes.every((shape) => shape[flag]);
    drawing.update(row.shapes.map((shape) => ({ id: shape.id, [flag]: value })));
  };

  const remove = (row: Row) => drawing.remove(row.shapes.map((shape) => shape.id));

  const expand = (row: Row, expanded: boolean) => {
    if (expanded) open.add(row.key);
    else open.delete(row.key);
    sync();
  };

  const act = (row: Row, action: string | undefined) => {
    if (action === "hide") toggle(row, "hidden");
    else if (action === "lock") toggle(row, "locked");
    else if (action === "delete") remove(row);
  };

  let pressedWithoutShift: string | undefined;
  const choose = (row: Row, keys: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => {
    const { ids } = drawing.selection;
    const pressed = rows.get(pressedWithoutShift ?? "");
    const rangeStart = pressed && isPicked(pressed, ids) ? pressed : rowShowing(ids.at(-1));
    const from = rangeStart ? order.indexOf(rangeStart) : -1;
    if (keys.shiftKey && from >= 0) {
      const to = order.indexOf(row);
      const [lo, hi] = from < to ? [from, to] : [to, from];
      // between the ends, the row of an open group stands for no more than the rows in sight
      const range = order
        .slice(lo, hi + 1)
        .filter((r, i) => i === 0 || i === hi - lo || !(r.childList && open.has(r.key)));
      drawing.select([...new Set(range.flatMap(pickOf))]);
      return;
    }
    const own = pickOf(row);
    if (keys.ctrlKey || keys.metaKey) {
      drawing.select(
        isPicked(row, ids) ? ids.filter((id) => !own.includes(id)) : [...new Set([...ids, ...own])],
      );
    } else {
      drawing.select(own);
    }
    pressedWithoutShift = row.key;
  };

  list.addEventListener("click", (event) => {
    const row = rowOf(event.target);
    const { target } = event;
    if (!row || !(target instanceof Element) || target === row.childList) return;
    const b = target.closest("button");
    if (b && b === row.expander) expand(row, !open.has(row.key));
    else if (!stopped(row)) {
      if (b) act(row, b.dataset.action);
      else if (!target.closest(".p2d-layer-grip")) choose(row, event);
    }
  });

  list.addEventListener("focusin", (event) => {
    const row = rowOf(event.target);
    if (!row || row.key === roving) return;
    roving = row.key;
    updateRoving();
  });

  list.addEventListener("keydown", (event) => {
    const row = rowOf(event.target);
    if (!row || event.target !== row.element || event.isComposing || event.defaultPrevented) return;
    const key = event.key;
    const selects = key === "Enter" || key === " ";
    if ((event.ctrlKey || event.metaKey) && !selects) return;
    const at = order.indexOf(row);
    const focus = (i: number) => order[i]?.element.focus();
    if (key === "ArrowUp" || key === "ArrowDown") {
      const down = key === "ArrowDown";
      if (!event.altKey) focus(at + (down ? 1 : -1));
      else if (!stopped(row)) move(row, sameLevel(row).indexOf(row) + (down ? 1 : -1));
    } else if (event.altKey) {
      return;
    } else if (key === "ArrowRight" && row.expander) {
      expand(row, true);
    } else if (key === "ArrowLeft" && (row.expander || row.parent)) {
      if (row.expander && open.has(row.key)) expand(row, false);
      else row.parent?.element.focus();
    } else if (key === "Home" || key === "End") {
      focus(key === "Home" ? 0 : order.length - 1);
    } else if (stopped(row)) {
      return;
    } else if (selects) {
      choose(row, event);
    } else if (key === "Delete" || key === "Backspace") {
      remove(row);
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
    for (const row of sameLevel(dragged)) {
      if (row === dragged) continue;
      const r = row.element.getBoundingClientRect();
      if (y > r.top + r.height / 2) t++;
    }
    return t;
  };

  const showDrop = (d: Drag) => {
    const level = sameLevel(d.row);
    if (d.target === level.indexOf(d.row)) {
      drop.hidden = true;
      return;
    }
    const others = level.filter((row) => row !== d.row);
    const base = body.getBoundingClientRect();
    const before = others[d.target];
    const next = (before ?? others[d.target - 1])?.element.getBoundingClientRect();
    const y = (before ? next?.top : next?.bottom) ?? base.top;
    drop.style.top = `${y - base.top}px`;
    drop.style.left = d.row.parent && next ? `${next.left - base.left}px` : "";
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
    const from = sameLevel(d.row).indexOf(d.row);
    if (commit && from >= 0 && d.target !== from && !stopped(d.row)) move(d.row, d.target);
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
      target: sameLevel(row).indexOf(row),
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
    settings,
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
