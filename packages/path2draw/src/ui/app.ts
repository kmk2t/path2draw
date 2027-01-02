import {
  type CanvasView,
  type Drawing,
  type DrawingChange,
  type DrawingData,
  draw,
  isValidationError,
  type Tool,
  zoomGestures,
} from "../index.ts";
import {
  alignIn,
  freezeShapes,
  frozenShapes,
  internals,
  isDestroyed,
  onFreeze,
  onPaint,
  onWrite,
  patchesOf,
  sameValues,
  toolEnvOf,
  writeShapes,
} from "../pointer/internals.ts";
import type { DrawingApp, DrawingAppOptions, ShapeData } from "../publicInterface.ts";
import { canvasShift, shiftBesideSheet } from "./beside-sheet.ts";
import { mountClearNotice } from "./clear-notice.ts";
import { wholeCanvas } from "./clear-room.ts";
import { type ConvertOnPress, convertOnPress } from "./convert-on-press.ts";
import { paintDots } from "./dots.ts";
import { savedShapesOf } from "./drawn.ts";
import { selectionDuplicator } from "./duplicate-selection.ts";
import { createEditor, type Editor, onSettled } from "./editor.ts";
import { mountExport, OUTPUTS, paintPicture, possibleOutputs } from "./export.ts";
import { floatOver } from "./floating.ts";
import { mountHistory, mountNewPage } from "./history.ts";
import { isInfinite, isInfiniteData } from "./infinite.ts";
import { injectStyle } from "./inject-style.ts";
import { bindImageInput, mountInsertImage } from "./insert-image.ts";
import type { SettingsTab } from "./inspector.ts";
import { type Layers, mountLayers } from "./layers.ts";
import { isLowAndWide, layOut, type Slot, watchRoom } from "./layout.ts";
import { mountPaintButton } from "./paint.ts";
import { mountPalette, type Palette } from "./palette.ts";
import { createPlayback, mountPlay } from "./playback.ts";
import { activeElementOf, hidePopup, isPopupOpen, isShown } from "./popup.ts";
import { mountScrollBar, type ScrollBar } from "./scroll-bar.ts";
import { mountSelectionBar, type SelectionBar } from "./selection-bar.ts";
import { selectionOnCanvas } from "./selection-on-canvas.ts";
import { bindShortcuts, takesText } from "./shortcuts.ts";
import css from "./style.css?inline";
import { createSvgIcon, setIcon } from "./svg.ts";
import { sizeTextsWhileTyping } from "./text-size.ts";
import { mountToolbar, type Part } from "./toolbar.ts";
import {
  DEFAULT_FIRST_TOOL,
  DEFAULT_TOOL_NAMES,
  findTool,
  resolveTools,
  type ToolDef,
  type ToolName,
} from "./tools.ts";
import { mountWidths } from "./widths.ts";
import { mountZoomBar } from "./zoom-bar.ts";

export type { DrawingApp, DrawingAppOptions };

const FALLBACK = { width: 800, height: 600 };

export const SAVE_DELAY_MS = 300;

const LAYERS_ICON = () => createSvgIcon("m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5");

let apps = 0;

export function savedText(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readSaved(text: string | null): DrawingData | "unreadable" | undefined {
  if (!text) return undefined;
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed === null) return undefined;
    return typeof parsed === "object" ? (parsed as DrawingData) : "unreadable";
  } catch {
    return "unreadable";
  }
}

function savedShapes(text: string | null): Map<string, ShapeData> | "unreadable" {
  const saved = readSaved(text);
  if (saved === undefined) return new Map();
  if (saved === "unreadable") return saved;
  try {
    return savedShapesOf(saved);
  } catch (error) {
    if (!isValidationError(error)) throw error;
    return "unreadable";
  }
}

export function isAnotherTabsSave(event: Event, key: string): event is StorageEvent {
  return (
    event instanceof StorageEvent &&
    event.storageArea === localStorage &&
    // null: the other tab called localStorage.clear()
    (event.key === key || event.key === null)
  );
}

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent?: HTMLElement,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  parent?.append(e);
  return e;
}

function checkTheme(value: unknown): "auto" | "light" | "dark" {
  if (value !== "auto" && value !== "light" && value !== "dark") {
    throw new TypeError('mountDrawingApp: theme must be "auto", "light" or "dark"');
  }
  return value;
}

function checkPositiveOpt(field: string, value: unknown): void {
  if (value === undefined) return;
  if (typeof value !== "number") throw new TypeError(`mountDrawingApp: ${field} must be a number`);
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`mountDrawingApp: ${field} must be a finite number greater than 0`);
  }
}

function checkColorOpt(field: string, value: unknown): void {
  if (value === undefined) return;
  if (typeof value !== "string") throw new TypeError(`mountDrawingApp: ${field} must be a string`);
  if (value.length > 200) {
    throw new RangeError(`mountDrawingApp: ${field} must be at most 200 characters`);
  }
}

export function validateAppOptions(options: DrawingAppOptions, tools: readonly ToolDef[]): void {
  const {
    fit = "contain",
    scrollBeyond,
    theme = "auto",
    lang,
    shortcuts,
    export: exported,
  } = options;
  if (fit !== "contain" && fit !== "width" && fit !== "auto") {
    throw new TypeError('mountDrawingApp: fit must be "contain", "width" or "auto"');
  }
  if (scrollBeyond !== undefined) {
    if (fit !== "contain") {
      throw new TypeError('mountDrawingApp: scrollBeyond requires fit: "contain"');
    }
    if (typeof scrollBeyond !== "object" || scrollBeyond === null) {
      throw new TypeError("mountDrawingApp: scrollBeyond must be an object with width and height");
    }
    checkPositiveOpt("scrollBeyond.width", scrollBeyond.width ?? null);
    checkPositiveOpt("scrollBeyond.height", scrollBeyond.height ?? null);
  }
  checkTheme(theme);
  if (lang !== undefined && lang !== "en" && lang !== "ja") {
    throw new TypeError('mountDrawingApp: lang must be "en" or "ja"');
  }
  if (shortcuts !== undefined && typeof shortcuts !== "boolean" && shortcuts !== "window") {
    throw new TypeError('mountDrawingApp: shortcuts must be a boolean or "window"');
  }
  if (exported !== undefined && typeof exported !== "boolean") {
    if (!Array.isArray(exported) || exported.some((output) => !OUTPUTS.includes(output))) {
      throw new TypeError(
        'mountDrawingApp: export must be a boolean or an array of "copy" / "share" / "png" / "svg"',
      );
    }
  }
  if (options.insertImage !== undefined && typeof options.insertImage !== "boolean") {
    throw new TypeError("mountDrawingApp: insertImage must be a boolean");
  }
  if (!["undefined", "boolean", "function"].includes(typeof options.trace)) {
    throw new TypeError("mountDrawingApp: trace must be a boolean or a function");
  }
  if (options.animate !== undefined && typeof options.animate !== "function") {
    throw new TypeError("mountDrawingApp: animate must be the animate of path2draw/animate");
  }
  if (options.colors !== undefined && options.colors !== false && !Array.isArray(options.colors)) {
    throw new TypeError("mountDrawingApp: colors must be an array or false");
  }
  if (options.lineWidths !== undefined && options.lineWidths !== false) {
    if (!Array.isArray(options.lineWidths)) {
      throw new TypeError("mountDrawingApp: lineWidths must be an array or false");
    }
    for (const item of options.lineWidths) {
      checkPositiveOpt("lineWidths", typeof item === "object" && item !== null ? item.value : item);
    }
  }
  checkPositiveOpt("width", options.width);
  checkPositiveOpt("height", options.height);
  checkPositiveOpt("lineWidth", options.lineWidth);
  checkColorOpt("color", options.color);
  if (options.fill !== null) checkColorOpt("fill", options.fill);
  checkColorOpt("background", options.background);
  if (options.tool !== undefined) {
    if (typeof options.tool !== "string" || !findTool(tools, options.tool)) {
      throw new TypeError(`mountDrawingApp: no tool has the id "${String(options.tool)}"`);
    }
  }
}

export function mountDrawingApp(container: Element, options: DrawingAppOptions = {}): DrawingApp {
  const sized = withImageSize(options);
  const tools = resolveTools(sized.tools ?? DEFAULT_TOOL_NAMES);
  validateAppOptions(sized, tools);
  injectStyle(container, css);
  return mount(container, sized, tools);
}

function loadedSize(image: CanvasImageSource): { width: number; height: number } | undefined {
  const { width, height } =
    image instanceof HTMLImageElement
      ? { width: image.naturalWidth, height: image.naturalHeight }
      : (image as { width: unknown; height: unknown });
  const loaded = !(image instanceof HTMLImageElement) || image.complete;
  return loaded &&
    typeof width === "number" &&
    typeof height === "number" &&
    width > 0 &&
    height > 0
    ? { width, height }
    : undefined;
}

export function withImageSize(options: DrawingAppOptions): DrawingAppOptions {
  const image = options.backgroundImage;
  if (image === undefined) return options;
  const size = loadedSize(image);
  if (!size) {
    throw new TypeError(
      "path2draw/ui: backgroundImage has not loaded; pass an <img> after `await img.decode()`, an ImageBitmap or a canvas",
    );
  }
  const aspect = size.width / size.height;
  const width =
    options.width ?? (options.height === undefined ? size.width : options.height * aspect);
  const height = options.height ?? width / aspect;
  return { ...options, width, height };
}

const WIDTH_FITS_BELOW_THIS_SHARE_OF_THE_ROOM = 0.45;
const MORE_THAN_ANY_ROUNDING_ERROR = 1 + 1e-9;
const AN_EDGE_THIS_FAR_OUT_IS_OUTSIDE_THE_ROOM_CSS_PX = 0.5;
const AS_FAR_AS_THE_SHADOW_REACHES = "calc(0px - var(--_p2d-shadow-reach))";

interface Size {
  width: number;
  height: number;
}

interface RoomFit {
  mode: "contain" | "width" | "scroll";
  units: number;
}

function roomOf(stage: HTMLElement): Size | undefined {
  const style = getComputedStyle(stage);
  const width = Number.parseFloat(style.width);
  const height = Number.parseFloat(style.height);
  return width > 0 && height > 0 ? { width, height } : undefined;
}

function fitOf(
  room: Size | undefined,
  paper: Size,
  fit: NonNullable<DrawingAppOptions["fit"]>,
  page: DrawingAppOptions["scrollBeyond"],
): RoomFit {
  const showing = (mode: RoomFit["mode"], units: number): RoomFit => ({
    mode,
    units,
  });
  if (!room) return showing(fit === "width" ? "width" : "contain", paper.width);
  const theHeightFitsWhenTheWidthDoes = (paper.width * room.height) / room.width >= paper.height;
  // The wheel scrolls a paper that is taller than its view by any fraction, so the view is not
  // left a rounding error shorter than the paper
  const theWholePaper = theHeightFitsWhenTheWidthDoes
    ? paper.width
    : ((paper.height * room.width) / room.height) * MORE_THAN_ANY_ROUNDING_ERROR;
  if (page) {
    const scale = Math.min(room.width / page.width, room.height / page.height);
    return Math.min(room.width / paper.width, room.height / paper.height) >= scale
      ? showing("contain", theWholePaper)
      : showing("scroll", room.width / scale);
  }
  const widthOfTheWholePaper = Math.min(room.width, (room.height * paper.width) / paper.height);
  const wide =
    fit === "width" ||
    (fit === "auto" && widthOfTheWholePaper < WIDTH_FITS_BELOW_THIS_SHARE_OF_THE_ROOM * room.width);
  return wide
    ? showing("width", Math.max(paper.width, room.width))
    : showing("contain", theWholePaper);
}

const NOTHING: readonly never[] = Object.freeze([]);
const NOTHING_SELECTED = Object.freeze({ ids: NOTHING, shapes: NOTHING, bounds: null });
const VIEW_BEFORE_THE_DRAWING = Object.freeze({ fit: "contain", zoom: 1, maxZoom: 8 });

function createDeferredDrawing(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  initialColor: string,
  initialFill: string | null,
  initialLineWidth: number,
) {
  let real: Drawing | undefined;
  let pendingTool: Tool | null = null;
  let pendingColor = initialColor;
  let pendingFill = initialFill;
  let pendingLineWidth = initialLineWidth;
  type Listener = (...args: never[]) => void;
  type Subscribe<L extends Listener = Listener> = (drawing: Drawing, listener: L) => () => void;
  const waiting = new Map<Listener, Subscribe>();
  const stops = new Map<Listener, () => void>();
  const later =
    <L extends Listener>(subscribe: Subscribe<L>) =>
    (listener: L): (() => void) => {
      if (real) return subscribe(real, listener);
      const own = ((...args: Parameters<L>) => listener(...args)) as L;
      waiting.set(own, subscribe as unknown as Subscribe);
      return () => {
        waiting.delete(own);
        stops.get(own)?.();
        stops.delete(own);
      };
    };
  const proxy = new Proxy({} as Drawing, {
    get(_target, prop) {
      if (real) {
        const value = Reflect.get(real, prop, real);
        return typeof value === "function" && prop !== "tool" ? value.bind(real) : value;
      }
      switch (prop) {
        case "tool":
          return pendingTool;
        case "color":
          return pendingColor;
        case "fill":
          return pendingFill;
        case "lineWidth":
          return pendingLineWidth;
        case "view":
          return VIEW_BEFORE_THE_DRAWING;
        case "width":
          return width;
        case "height":
          return height;
        case "active":
        case "canUndo":
        case "canRedo":
          return false;
        case "shapes":
          return NOTHING;
        case "selection":
          return NOTHING_SELECTED;
        case "getByIds":
          return () => [];
        case "redraw":
          return () => {};
        case "onChange":
          return later((drawing, listener: (change: DrawingChange) => void) =>
            drawing.onChange(listener),
          );
        case "toJSON":
          return () => ({ schema: 2, width, height, shapes: {} });
        default:
          return undefined;
      }
    },
    set(_target, prop, value) {
      if (real) return Reflect.set(real, prop, value, real);
      if (prop === "tool") pendingTool = value as Tool | null;
      else if (prop === "color") pendingColor = value as string;
      else if (prop === "fill") pendingFill = value as string | null;
      else if (prop === "lineWidth") pendingLineWidth = value as number;
      return true;
    },
  });
  internals.set(proxy, {
    writeShapes: (changes) => !!real && writeShapes(real, changes),
    onWrite: later(onWrite),
    freezeShapes: (ids) => real && freezeShapes(real, ids),
    frozenShapes: () => frozenShapes(real),
    onFreeze: later(onFreeze),
    canvas,
    get env() {
      return real && toolEnvOf(real);
    },
    patchesOf: (items) => (real && patchesOf(real, items)) ?? { ids: [], patches: [] },
    align: (...given) => (real ? alignIn(real, ...given) : []),
    destroyed: () => !!real && isDestroyed(real),
    onPaint: later(onPaint),
  });

  return {
    proxy,
    pending: () => ({
      tool: pendingTool,
      color: pendingColor,
      fill: pendingFill,
      lineWidth: pendingLineWidth,
    }),
    attach(drawing: Drawing) {
      real = drawing;
      for (const [own, subscribe] of waiting) stops.set(own, subscribe(drawing, own));
      waiting.clear();
    },
  };
}

function mount(container: Element, options: DrawingAppOptions, tools: ToolDef[]): DrawingApp {
  const {
    colors,
    lineWidths,
    undo = true,
    clear = true,
    layers = true,
    export: exported = true,
    insertImage = true,
    shortcuts = true,
    zoom = true,
    paintPopover = true,
    backgroundImage: image,
    background = image ? undefined : "#fff",
    storageKey,
    onChange,
    fit = "contain",
    scrollBeyond,
    trace = true,
    animate,
  } = options;
  let currentTheme: "auto" | "light" | "dark" = options.theme ?? "auto";
  const { fileName = "drawing" } = options;
  const outputs = possibleOutputs(exported === true ? OUTPUTS : exported || [], fileName);
  const on: Record<Slot, boolean> = {
    history: undo,
    newPage: clear,
    zoom,
    insert: insertImage,
    play: !!animate,
    export: outputs.length > 0,
    layersButton: layers,
    toolbar: true,
    palette: colors !== false,
    widths: lineWidths !== false,
    stage: true,
    layers,
  };
  const id = `p2d-app-${++apps}`;

  const root = element("div", "p2d-root p2d-app");
  root.tabIndex = -1;
  const applyTheme = (next: "auto" | "light" | "dark") => {
    currentTheme = next;
    if (next === "auto") delete root.dataset.p2dTheme;
    else root.dataset.p2dTheme = next;
  };
  applyTheme(currentTheme);
  const layout = layOut(root, "standard", (slot) => on[slot]);
  const stage = layout.box("stage");
  const canvas = element("canvas", "p2d-app-canvas", stage);
  const shadowCornersAndHintOfThePaper = element("div", "p2d-app-paper", stage);
  const hint = element("p", "p2d-app-hint", shadowCornersAndHintOfThePaper);
  canvas.hidden = true;
  shadowCornersAndHintOfThePaper.setAttribute("aria-hidden", "true");
  container.append(root);

  let drawing: Drawing | undefined;
  let editor: Editor | undefined;
  const stops: (() => void)[] = [];
  const parts: Part[] = [];
  let destroyed = false;
  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    for (const stop of stops.splice(0).reverse()) stop();
    for (const part of parts.splice(0).reverse()) part.destroy();
    editor?.destroy();
    drawing?.destroy();
    root.remove();
  };

  try {
    let shown: Drawing | undefined;
    const drawOptionsOf = (infinite: boolean) => ({
      background: infinite ? (options.background ?? "#fff") : background,
      zoom: zoom || infinite ? zoomGestures() : null,
      ...(infinite
        ? {
            beforeDraw(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) {
              if (shown) paintDots(ctx, canvas.width, canvas.height, shown.view.zoom);
            },
          }
        : { panMargin: zoom ? 0.5 : 0 }),
      ...(image &&
        !infinite && {
          beforeDraw(ctx: CanvasRenderingContext2D) {
            if (shown) paintPicture(ctx, image, shown.width, shown.height);
          },
        }),
    });
    const opened = (data: DrawingData): Drawing => {
      const infinite = isInfiniteData(data);
      if (infinite) canvas.hidden = false;
      return draw(canvas, {
        ...drawOptionsOf(infinite),
        ...(!infinite && {
          width: options.width ?? FALLBACK.width,
          height: options.height ?? FALLBACK.height,
        }),
        data,
      });
    };

    let keepsUnreadableSave = false;
    let lastSeenSave = storageKey === undefined ? null : savedText(storageKey);
    if (options.data !== undefined) {
      drawing = opened(options.data);
    } else if (storageKey !== undefined) {
      const saved = readSaved(lastSeenSave);
      if (saved === "unreadable") {
        keepsUnreadableSave = true;
      } else if (saved !== undefined) {
        try {
          drawing = opened(saved);
        } catch (error) {
          if (!isValidationError(error)) throw error;
          keepsUnreadableSave = true;
        }
      }
    }

    if (!drawing && options.width === undefined && options.height === undefined) {
      canvas.hidden = false;
      drawing = draw(canvas, drawOptionsOf(true));
    } else if (!drawing && options.width !== undefined && options.height !== undefined) {
      drawing = draw(canvas, {
        ...drawOptionsOf(false),
        width: options.width,
        height: options.height,
      });
    }

    const infinite = drawing !== undefined && isInfinite(drawing);
    const givenNoSize = options.width === undefined && options.height === undefined && !image;
    if (givenNoSize && infinite && (options.fit !== undefined || scrollBeyond !== undefined)) {
      throw new RangeError(
        "mountDrawingApp: fit and scrollBeyond need a paper: give width and height, or leave them out on an infinite canvas",
      );
    }
    if (infinite) shown = drawing;
    const picture = infinite ? undefined : image;

    const deferred = drawing
      ? undefined
      : createDeferredDrawing(
          canvas,
          options.width ?? FALLBACK.width,
          options.height ?? FALLBACK.height,
          options.color ?? "#1f2328",
          options.fill ?? null,
          options.lineWidth ?? 5,
        );
    if (drawing && picture) {
      shown = drawing;
      drawing.redraw();
    }

    const editorDrawing = drawing ?? (deferred?.proxy as Drawing);
    const mountedEditor = createEditor(editorDrawing, {
      tools,
      colors: colors === false ? [] : colors,
      widths: lineWidths === false ? [] : lineWidths,
      tool: options.tool ?? (options.tools ? undefined : DEFAULT_FIRST_TOOL),
      color: options.color,
      fill: options.fill,
      width: options.lineWidth,
      lang: options.lang,
      labels: options.labels,
    });
    editor = mountedEditor;
    const { labels } = mountedEditor;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", labels.drawing);
    hint.textContent = labels.drawHere;
    // The icon of the pen before the words, where the editor has that tool: the hint says what to
    // do with what
    const pen = mountedEditor.tools.find((tool) => tool.id === "pen");
    if (pen) {
      const icon = element("span", "p2d-icon");
      icon.setAttribute("aria-hidden", "true");
      setIcon(icon, pen.icon);
      hint.prepend(icon);
    }

    let selectionBar: SelectionBar | undefined;
    let convert: ConvertOnPress | undefined;
    const isConverting = () => !!convert?.isOpen;
    const placeSelectionBar = () => selectionBar?.place();
    const followTheBars = () => {
      placeSelectionBar();
      convert?.bringImageIntoView();
    };
    const floating =
      infinite && paintPopover
        ? floatOver(root, stage, canvas, editorDrawing, followTheBars)
        : undefined;
    if (floating) stops.push(floating.destroy);
    const room = () => floating?.room() ?? wholeCanvas(canvas.getBoundingClientRect());
    stops.push(sizeTextsWhileTyping(stage, canvas, labels, room));

    const listen = (target: EventTarget, type: string, listener: (event: Event) => void) => {
      target.addEventListener(type, listener);
      stops.push(() => target.removeEventListener(type, listener));
    };

    let disabledByThePage = false;
    const motions = animate && createPlayback(animate);
    const playback = motions?.playback;
    if (motions) stops.push(motions.destroy);
    const followPlayback = () => {
      const focused = activeElementOf(root);
      mountedEditor.disabled = disabledByThePage || !!playback?.playing;
      if (playback?.playing) root.dataset.p2dMotion = "play";
      else if (playback?.previewing) root.dataset.p2dMotion = "preview";
      else delete root.dataset.p2dMotion;
      const lostTheFocus =
        !!playback?.playing &&
        focused instanceof HTMLElement &&
        root.contains(focused) &&
        focused.matches(":disabled");
      if (lostTheFocus) root.focus({ preventScroll: true });
      keepTheSelectionBesideTheSheet();
    };

    const side = on.layers ? layout.box("layers") : undefined;
    if (side) {
      side.id = `${id}-layers`;
      side.hidden = true;
    }
    const toggle = element("button", "p2d-button p2d-app-toggle");
    let closeSheet = () => {};
    let openSection = (_section: "effects" | "motion", _opener: HTMLElement) => {};
    let openSettingsFromTheList = () => {};
    let openStyle = (_opener: HTMLElement) => {};
    let keepTheSelectionBesideTheSheet = () => {};
    let layersPart: Layers | undefined;
    const mounters: Partial<Record<Slot, (box: HTMLElement) => Part>> = {
      history: (box) => mountHistory(box, mountedEditor),
      newPage: (box) => mountNewPage(box, mountedEditor, clearOptions),
      zoom: (box) => mountZoomBar(box, mountedEditor, canvas, room),
      insert: (box) => mountInsertImage(box, mountedEditor, imageFailed),
      ...(playback && {
        play: (box) => mountPlay(box, mountedEditor, playback, () => disabledByThePage),
      }),
      export: (box) =>
        mountExport(box, mountedEditor, {
          outputs,
          animate,
          fileName,
          onExport: options.onExport,
          say: (message) => notice?.show(message),
          backgroundImage: picture,
        }),
      layersButton: (box) => {
        box.append(toggle);
        return { element: toggle, destroy: () => toggle.remove() };
      },
      toolbar: (box) => mountToolbar(box, mountedEditor),
      palette: (box) => {
        palette = mountPalette(namedInThePanel(box, labels.colors), mountedEditor, {
          custom: options.customColor ?? true,
          fill: true,
        });
        return palette;
      },
      widths: (box) =>
        mountWidths(namedInThePanel(box, labels.widths), mountedEditor, {
          custom: options.customLineWidth ?? true,
        }),
      layers: (box) => {
        layersPart = mountLayers(box, mountedEditor, {
          onClose: () => closeSheet(),
          onOpenSettings: () => openSettingsFromTheList(),
          inspector: options.inspector,
          customColor: options.customColor,
          playback,
        });
        return layersPart;
      },
    };
    const clearOptions = { confirmClear: options.confirmClear, onClear: () => notice?.show() };
    let palette: Palette | undefined;
    let paint: ReturnType<typeof mountPaintButton> | undefined;
    const paintBox = (box: HTMLElement) => {
      if (!paintPopover) return box;
      root.dataset.p2dPaint = "popover";
      paint ??= mountPaintButton(box, mountedEditor);
      return paint.panel;
    };
    // In the panel of the color button, the colors and the widths each get their name over them, as
    // in the details of a shape. The legend of each says it to a screen reader
    const namedInThePanel = (box: HTMLElement, name: string) => {
      const into = paintBox(box);
      if (into !== box) {
        const title = element("div", "p2d-paint-name", into);
        title.textContent = name;
        title.setAttribute("aria-hidden", "true");
      }
      return into;
    };
    const notice =
      clear || insertImage || on.export || storageKey !== undefined || trace
        ? mountClearNotice(stage, mountedEditor, placeSelectionBar)
        : undefined;
    if (notice) parts.push(notice);
    const imageFailed = () => notice?.show(labels.imageFailed);
    for (const slot of layout.slots) {
      const part = mounters[slot]?.(layout.box(slot));
      if (part) parts.push(part);
    }
    if (paint) parts.push(paint);
    const detailsAreThere = !!side && options.inspector !== false;
    if (detailsAreThere) paint?.replacePanelWhileSelected((opener) => openStyle(opener));
    const duplicate = selectionDuplicator(editorDrawing, canvas);
    const keys = shortcuts === false ? null : shortcuts === "window" ? window : root;
    let sheet: "layers" | "settings" | undefined;
    const setInert = () => {
      for (const [part, off] of [
        [layout.frame.querySelector(".p2d-app-top"), !!sheet || isConverting()],
        [layout.frame.querySelector(".p2d-app-controls"), !!sheet],
        [stage, !!sheet],
        [side, isConverting()],
      ] as const) {
        part?.toggleAttribute("inert", off);
      }
    };
    if (tools.some((tool) => tool.selects)) {
      const controls = layout.frame.querySelector<HTMLElement>(".p2d-app-controls");
      if (trace && controls) {
        convert = convertOnPress(controls, mountedEditor, {
          trace,
          id,
          root,
          canvas,
          keys: keys ?? root,
          uncoveredCanvas: floating?.room,
          onToggle() {
            setInert();
            selectionBar?.sync();
            floating?.sync();
          },
          onLoadFailed: () => notice?.show(labels.convertNotLoaded),
        });
        stops.push(convert.destroy);
      }
      selectionBar = mountSelectionBar(stage, mountedEditor, canvas, {
        duplicate,
        uncoveredCanvas: room,
        notice: notice?.element,
        colors: paint && palette && { paint, palette },
        openStyle: detailsAreThere ? (opener) => openStyle(opener) : undefined,
        convert,
        openEffects: detailsAreThere ? (opener) => openSection("effects", opener) : undefined,
        openMotion:
          detailsAreThere && playback ? (opener) => openSection("motion", opener) : undefined,
        settingsAreOpen: () => sheet === "settings",
      });
      parts.push(selectionBar);
    }

    if (side) {
      toggle.type = "button";
      toggle.setAttribute("aria-label", labels.layers);
      toggle.setAttribute("aria-controls", side.id);
      toggle.title = labels.layers;
      element("span", "p2d-icon", toggle).append(LAYERS_ICON());

      const canLayOutWide =
        typeof CSS !== "undefined" && CSS.supports("container-type: inline-size");
      let wide: boolean | undefined;
      const scrim = element("div", "p2d-app-scrim", layout.frame);
      const settings = layersPart?.settings;
      const layersTitle = side.querySelector(".p2d-layers-title");
      // On a wide infinite canvas the list lies on the drawing: the view scrolls so that the selected
      // shapes are beside it, and back when it closes, unless the view was changed in between
      let scrolledForTheList: { readonly by: number; readonly view: string } | undefined;
      const viewNow = () => {
        const { left, top } = canvas.getBoundingClientRect();
        const { x, y } = editorDrawing.pointOf({ clientX: left, clientY: top });
        return `${x} ${y} ${editorDrawing.view.zoom}`;
      };
      const showTheSelectionBesideTheList = () => {
        const shapes = floating && wide && !side.hidden ? shapesOnTheCanvas() : undefined;
        if (!shapes) return;
        const at = stage.getBoundingClientRect();
        const covering = side.getBoundingClientRect();
        if (shapes.top > covering.bottom - at.top) return;
        const by = -shiftBesideSheet(shapes, room(), at, {
          side: "right",
          edge: covering.left - at.left,
        }).x;
        if (!(by > 0)) return;
        editorDrawing.changeCanvas({ scrollBy: { x: by, y: 0 } });
        scrolledForTheList = { by, view: viewNow() };
      };
      const scrollBackFromTheList = () => {
        const scrolled = scrolledForTheList;
        scrolledForTheList = undefined;
        if (!scrolled || scrolled.view !== viewNow()) return;
        editorDrawing.changeCanvas({ scrollBy: { x: -scrolled.by, y: 0 } });
      };
      const setOpen = (open: boolean, tab?: SettingsTab) => {
        const opens = open && side.hidden;
        side.hidden = !open;
        scrim.hidden = !open;
        sheet = !open || wide ? undefined : tab ? "settings" : "layers";
        toggle.setAttribute("aria-expanded", String(open && sheet !== "settings"));
        const asDialog = {
          role: "dialog",
          "aria-modal": "true",
          "aria-labelledby": (sheet === "settings" ? settings?.title : layersTitle)?.id ?? "",
        };
        for (const [name, value] of Object.entries(asDialog)) {
          if (sheet) side.setAttribute(name, value);
          else side.removeAttribute(name);
        }
        if (sheet) root.dataset.p2dSheet = sheet;
        else delete root.dataset.p2dSheet;
        settings?.show(sheet === "settings" ? tab : undefined);
        setInert();
        floating?.sync();
        if (opens) showTheSelectionBesideTheList();
        else if (!open) scrollBackFromTheList();
      };
      const syncWhatTheSettingsHide = () => {
        selectionBar?.sync();
        keepTheSelectionBesideTheSheet();
      };
      const shapesOnTheCanvas = selectionOnCanvas(editorDrawing, canvas);
      const shift = canvasShift(canvas);
      keepTheSelectionBesideTheSheet = () => {
        const shapes =
          sheet === "settings" && !playback?.previewing ? shapesOnTheCanvas() : undefined;
        if (!shapes) {
          shift.to(undefined);
          return;
        }
        const at = stage.getBoundingClientRect();
        const covering = side.getBoundingClientRect();
        shift.to(
          shiftBesideSheet(
            shapes,
            room(),
            at,
            isLowAndWide(root)
              ? { side: "right", edge: covering.left - at.left }
              : { side: "bottom", edge: covering.top - at.top },
          ),
        );
      };
      stops.push(() => shift.to(undefined));
      stops.push(editorDrawing.onChange(() => keepTheSelectionBesideTheSheet()));
      const closeButton = () => side.querySelector<HTMLElement>(".p2d-layers-close");
      let cameFrom: { readonly button: HTMLElement; readonly wasOpen: boolean } | undefined;
      closeSheet = () => {
        const { button, wasOpen } = cameFrom ?? { button: toggle, wasOpen: false };
        cameFrom = undefined;
        if (!wasOpen) setOpen(false);
        syncWhatTheSettingsHide();
        (isShown(button) ? button : toggle).focus();
      };
      const openFrom = (button: HTMLElement) => {
        cameFrom = { button, wasOpen: !side.hidden };
        if (side.hidden) setOpen(true);
      };
      const openSettings = (tab: SettingsTab, button: HTMLElement) => {
        cameFrom = { button, wasOpen: false };
        setOpen(true, tab);
        settings?.focusFirstField();
        syncWhatTheSettingsHide();
      };
      openSettingsFromTheList = () => {
        cameFrom = undefined;
        setOpen(true, "style");
        settings?.focusTab();
        syncWhatTheSettingsHide();
      };
      openStyle = (button) => {
        if (wide) openFrom(button);
        else {
          cameFrom = { button, wasOpen: false };
          setOpen(true, "style");
        }
        if (!settings?.focusColor()) settings?.focusFirstField();
        syncWhatTheSettingsHide();
      };
      openSection = (name, button) => {
        if (!wide) {
          openSettings(name, button);
          return;
        }
        openFrom(button);
        const section = side.querySelector<HTMLDetailsElement>(`[data-section="${name}"]`);
        if (!section) return;
        section.open = true;
        section.querySelector<HTMLElement>("input, select")?.focus({ preventScroll: true });
        // Not scrollIntoView(): it scrolls the page around the app too.
        for (const [selector, pinned] of [
          [".p2d-inspector", "legend"],
          [".p2d-layers", ".p2d-layers-head"],
        ] as const) {
          const scroller = side.querySelector(selector);
          const pinnedHeader = scroller?.querySelector<HTMLElement>(pinned);
          if (!scroller || !pinnedHeader) continue;
          scroller.scrollTop +=
            section.getBoundingClientRect().top -
            scroller.getBoundingClientRect().top -
            pinnedHeader.offsetHeight;
        }
      };
      listen(side, "focusout", (event) => {
        const to = event instanceof FocusEvent && event.relatedTarget;
        // Safari gives the focus of a pressed button to the app around the list
        if (to instanceof Node && !side.contains(to) && !to.contains(side)) cameFrom = undefined;
      });
      const followWidth = () => {
        const now =
          canLayOutWide && root.clientWidth >= layout.layersBesideFrom && !isLowAndWide(root);
        if (now === wide) return;
        wide = now;
        setOpen(now && !side.hidden);
        syncWhatTheSettingsHide();
      };
      followWidth();
      const observer = new ResizeObserver(() => {
        followWidth();
        keepTheSelectionBesideTheSheet();
      });
      observer.observe(root);
      observer.observe(side);
      stops.push(() => observer.disconnect());
      listen(toggle, "click", () => {
        cameFrom = undefined;
        setOpen(toggle.getAttribute("aria-expanded") !== "true");
        syncWhatTheSettingsHide();
        if (!wide && !side.hidden) closeButton()?.focus();
      });
      listen(side, "keydown", (event) => {
        if (!(event instanceof KeyboardEvent)) return;
        if (event.key !== "Tab" || wide || side.hidden) return;
        const stops = [
          ...side.querySelectorAll<HTMLElement>(
            "button, input, textarea, select, summary, [tabindex]",
          ),
        ].filter(
          (el) => el.tabIndex >= 0 && !el.matches(":disabled") && el.checkVisibility?.() !== false,
        );
        const [first, last] = [stops[0], stops.at(-1)];
        if (event.target !== (event.shiftKey ? first : last)) return;
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      });
      scrim.onclick = closeSheet;
      listen(root, "keydown", (event) => {
        if (!(event instanceof KeyboardEvent)) return;
        if (event.key !== "Escape" || event.defaultPrevented || side.hidden) return;
        if (wide && !cameFrom) return;
        const inside =
          event.target instanceof Node && (side.contains(event.target) || event.target === toggle);
        if (!inside) return;
        event.preventDefault();
        closeSheet();
      });
    }

    const fitTheRoom = (width: number, height: number): CanvasView["fit"] => {
      const { mode, units } = fitOf(roomOf(stage), { width, height }, fit, scrollBeyond);
      stage.dataset.p2dFit = mode;
      if (scrollBeyond && keys) {
        if (mode === "scroll") canvas.tabIndex = 0;
        else canvas.removeAttribute("tabindex");
      }
      return { width: units };
    };

    if (deferred) {
      const room = stage.getBoundingClientRect();
      const width = options.width ?? (Math.round(room.width) || FALLBACK.width);
      const height = options.height ?? (Math.round(room.height) || FALLBACK.height);
      const nextFit = fitTheRoom(width, height);
      canvas.hidden = false;
      const pending = deferred.pending();
      const real = draw(canvas, {
        ...drawOptionsOf(false),
        width,
        height,
        fit: nextFit,
        tool: pending.tool,
        color: pending.color,
        fill: pending.fill,
        lineWidth: pending.lineWidth,
      });
      drawing = real;
      if (picture) {
        shown = real;
        real.redraw();
      }
      deferred.attach(real);
    }

    const mountedDrawing = drawing as Drawing;
    playback?.onChange(followPlayback);
    motions?.connect(mountedDrawing);
    const percent = (share: number) => `${share * 100}%`;
    const followPaper = () => {
      const box = canvas.getBoundingClientRect();
      if (!(box.width > 0 && box.height > 0)) return;
      const from = mountedDrawing.pointOf({ clientX: box.left, clientY: box.top });
      const to = mountedDrawing.pointOf({ clientX: box.right, clientY: box.bottom });
      const across = to.x - from.x;
      const down = to.y - from.y;
      if (!(across > 0 && down > 0)) return;
      const [whileTypingX, whileTypingY] = canvas.style.translate.split(" ").map(Number.parseFloat);
      const x = (whileTypingX || 0) / box.width - from.x / across;
      const y = (whileTypingY || 0) / box.height - from.y / down;
      const width = mountedDrawing.width / across;
      const height = mountedDrawing.height / down;
      const { style } = shadowCornersAndHintOfThePaper;
      style.left = percent(x);
      style.width = percent(width);
      style.top = percent(y);
      style.height = percent(height);
      const right = x + width - 1;
      const bottom = y + height - 1;
      const cutFromTheHint = (beyondTheRoom: number, side: number) =>
        percent(Math.max(0, beyondTheRoom / side));
      hint.style.inset = [
        cutFromTheHint(-y, height),
        cutFromTheHint(right, width),
        cutFromTheHint(bottom, height),
        cutFromTheHint(-x, width),
      ].join(" ");
      const cutAtTheRoomOrKeepTheShadow = (beyondTheRoom: number, side: number, pixels: number) =>
        beyondTheRoom * pixels > AN_EDGE_THIS_FAR_OUT_IS_OUTSIDE_THE_ROOM_CSS_PX
          ? percent(beyondTheRoom / side)
          : AS_FAR_AS_THE_SHADOW_REACHES;
      style.clipPath = `inset(${[
        cutAtTheRoomOrKeepTheShadow(-y, height, box.height),
        cutAtTheRoomOrKeepTheShadow(right, width, box.width),
        cutAtTheRoomOrKeepTheShadow(bottom, height, box.height),
        cutAtTheRoomOrKeepTheShadow(-x, width, box.width),
      ].join(" ")})`;
      style.setProperty(
        "--_p2d-room",
        `inset(${percent(-y / height)} ${percent(right / width)} ${percent(bottom / height)} ${percent(-x / width)} round var(--_p2d-radius))`,
      );
    };
    const scrollBars: ScrollBar[] = [];
    const followRoom = () => {
      if (!infinite) {
        mountedDrawing.changeCanvas({
          fit: fitTheRoom(mountedDrawing.width, mountedDrawing.height),
        });
        followPaper();
      }
      for (const bar of scrollBars) bar.sync();
      placeSelectionBar();
      mountedDrawing.redraw();
    };
    stops.push(
      mountedDrawing.onChange((change) => {
        if (change.view && !infinite) followPaper();
      }),
    );
    if (infinite) stage.dataset.p2dFit = "infinite";
    else {
      const shifts = new MutationObserver(followPaper);
      shifts.observe(canvas, { attributeFilter: ["style"] });
      stops.push(() => shifts.disconnect());
    }
    canvas.hidden = false;
    followRoom();

    if (!infinite && (fit !== "contain" || scrollBeyond)) {
      scrollBars.push(mountScrollBar(stage, canvas, mountedEditor, "y", keys));
    }
    if (!infinite && scrollBeyond)
      scrollBars.push(mountScrollBar(stage, canvas, mountedEditor, "x", null));
    parts.push(...scrollBars);
    stops.push(
      mountedDrawing.onChange((change) => {
        if (change.view) placeSelectionBar();
      }),
    );
    const observer = new ResizeObserver(followRoom);
    observer.observe(stage);
    stops.push(() => observer.disconnect());
    stops.push(watchRoom(root));
    floating?.watch();

    if (keys) {
      const viewHeight = () => room().bottom - room().top;
      stops.push(
        bindShortcuts(mountedEditor, keys, canvas, duplicate, {
          undo,
          zoom,
          viewHeight,
          onlyZooms: isConverting,
        }),
      );
    }
    if (playback) {
      const stopOnEscape = (event: Event) => {
        if (!(event instanceof KeyboardEvent) || event.key !== "Escape") return;
        if (event.isComposing || !(playback.playing || playback.previewing)) return;
        event.preventDefault();
        playback.end();
      };
      const CLICK_AFTER_PRESS_MS = 500;
      const endThePreviewAndKeepThePressFromTheUnseenSheet = (event: Event) => {
        if (!playback.previewing) return;
        playback.end();
        if (!sheet) return;
        event.preventDefault();
        event.stopPropagation();
        const swallow = (click: Event) => {
          click.preventDefault();
          click.stopPropagation();
        };
        root.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(
          () => root.removeEventListener("click", swallow, { capture: true }),
          CLICK_AFTER_PRESS_MS,
        );
      };
      const inside = keys ?? root;
      inside.addEventListener("keydown", stopOnEscape, { capture: true });
      root.addEventListener("pointerdown", endThePreviewAndKeepThePressFromTheUnseenSheet, {
        capture: true,
      });
      stops.push(() => {
        inside.removeEventListener("keydown", stopOnEscape, { capture: true });
        root.removeEventListener("pointerdown", endThePreviewAndKeepThePressFromTheUnseenSheet, {
          capture: true,
        });
      });
    }
    if (insertImage)
      stops.push(bindImageInput(mountedEditor, keys ?? root, root, imageFailed, isConverting));

    const update = () => {
      hint.hidden =
        !labels.drawHere ||
        picture !== undefined ||
        mountedDrawing.shapes.length > 0 ||
        mountedDrawing.active;
      canvas.dataset.tool = mountedEditor.tool;
    };
    stops.push(mountedEditor.watch(update));
    for (const type of ["pointerdown", "pointerup", "pointercancel"]) listen(canvas, type, update);
    listen(canvas, "pointerdown", () => {
      // The browser closes a popover only when the pointer is lifted, over what is being drawn
      for (const menu of root.querySelectorAll<HTMLElement>(".p2d-tool-menu")) {
        if (isPopupOpen(menu)) hidePopup(menu);
      }
      const active = activeElementOf(root);
      const typing = root.contains(active) && takesText(active ?? undefined);
      if (active !== canvas && !typing) root.focus({ preventScroll: true });
    });

    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    let toldNotSaved = false;
    const isSeen = () => !destroyed && !document.hidden;
    const tellNotSaved = () => {
      if (toldNotSaved || !isSeen()) return;
      toldNotSaved = true;
      notice?.show(labels.saveFailed);
    };
    const unsaved = new Set<string>();
    const flushPendingSave = () => {
      if (saveTimer === undefined || storageKey === undefined) return;
      const there = savedText(storageKey);
      if (there !== null && there !== lastSeenSave && !keepsUnreadableSave) takeInSave(there);
      clearTimeout(saveTimer);
      saveTimer = undefined;
      const empty = mountedDrawing.shapes.length === 0;
      try {
        if (keepsUnreadableSave && there !== null) {
          if (!empty) tellNotSaved();
          return;
        }
        const text = empty ? null : JSON.stringify(mountedDrawing);
        if (text === null) localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, text);
        lastSeenSave = text;
        unsaved.clear();
        keepsUnreadableSave = false;
        toldNotSaved = false;
      } catch {
        // localStorage throws where the browser blocks it or it is full: the drawing is not kept
        tellNotSaved();
      }
    };
    const takeInSave = (text: string | null) => {
      if (text === lastSeenSave && !keepsUnreadableSave) return;
      const theirs = savedShapes(text);
      if (theirs === "unreadable") {
        keepsUnreadableSave = true;
        return;
      }
      lastSeenSave = text;
      const { shapes } = mountedDrawing.toJSON() as { shapes?: Record<string, ShapeData> };
      const ours = new Map(Object.entries(shapes ?? {}));
      const changes: [string, ShapeData | null][] = [];
      for (const id of new Set([...ours.keys(), ...theirs.keys()])) {
        const shape = theirs.get(id);
        if (!unsaved.has(id) && !sameValues(ours.get(id), shape)) changes.push([id, shape ?? null]);
      }
      keepsUnreadableSave = !writeShapes(mountedDrawing, Object.fromEntries(changes));
      if (unsaved.size > 0) saveTimer ??= setTimeout(flushPendingSave, SAVE_DELAY_MS);
    };
    if (storageKey !== undefined) {
      listen(window, "storage", (event) => {
        if (isAnotherTabsSave(event, storageKey)) takeInSave(localStorage.getItem(storageKey));
      });
      // Firefox drops the storage events of a page in the back/forward cache
      listen(window, "pageshow", (event) => {
        if ((event as PageTransitionEvent).persisted) takeInSave(savedText(storageKey));
      });
      listen(window, "pagehide", flushPendingSave);
      listen(document, "visibilitychange", () => {
        if (document.visibilityState === "hidden") flushPendingSave();
      });
      stops.push(flushPendingSave);
    }
    if (storageKey !== undefined || onChange) {
      stops.push(
        onSettled(mountedDrawing, (change) => {
          if (Object.keys(change.shapes).length === 0) return;
          if (storageKey !== undefined) {
            for (const id of Object.keys(change.shapes)) unsaved.add(id);
            clearTimeout(saveTimer);
            saveTimer = setTimeout(flushPendingSave, SAVE_DELAY_MS);
          }
          onChange?.(mountedDrawing.toJSON());
        }),
      );
    }
    if (keepsUnreadableSave) notice?.show(labels.openFailed);

    return {
      drawing: mountedDrawing,
      get disabled() {
        return disabledByThePage;
      },
      set disabled(value: boolean) {
        disabledByThePage = Boolean(value);
        playback?.pause(disabledByThePage);
        followPlayback();
      },
      get theme() {
        return currentTheme;
      },
      set theme(value: "auto" | "light" | "dark") {
        applyTheme(checkTheme(value));
      },
      get tool(): string {
        return mountedEditor.tool;
      },
      set tool(id: ToolName | (string & {})) {
        mountedEditor.setTool(id);
      },
      destroy,
    };
  } catch (error) {
    destroy();
    throw error;
  }
}
