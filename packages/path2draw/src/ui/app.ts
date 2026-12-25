import {
  type CanvasView,
  type Drawing,
  type DrawingData,
  draw,
  isValidationError,
} from "../index.ts";
import { sameValues, sceneFromData, withPathsOnly, writeShapes } from "../pointer/internals.ts";
import { zoomGesturesWith } from "../pointer/zoom.ts";
import type { DrawingApp, DrawingAppOptions, ShapeData } from "../publicInterface.ts";
import { activeElementOf } from "./active-element.ts";
import { type ClearNotice, mountClearNotice } from "./clear-notice.ts";
import { wholeCanvas } from "./clear-room.ts";
import { paintDots } from "./dots.ts";
import { el } from "./el.ts";
import { type ExportButton, mountExportButton, OUTPUTS, possibleOutputs } from "./export.ts";
import { floatOver } from "./floating.ts";
import { mountHistory } from "./history.ts";
import { isInfinite, isInfiniteData } from "./infinite.ts";
import { injectStyle } from "./inject-style.ts";
import { bindImageInput, type InsertImages, mountInsertImage } from "./insert-image.ts";
import { pressWhenReady, type Rest, rest, whenIdle } from "./later.ts";
import { layOut, type Slot, watchRoom } from "./layout.ts";
import type { RestOfTheApp } from "./mount-rest.ts";
import { mountPaintButton, type PaintButton } from "./paint.ts";
import { paintPicture } from "./picture.ts";
import { createPlayback, mountPlay } from "./playback.ts";
import { bindShortcuts, takesText } from "./shortcuts.ts";
import { NOT_LOADED, onSettled, type StartedEditor, startEditor } from "./started-editor.ts";
import css from "./style.css?inline";
import { createSvgIcon } from "./svg.ts";
import { mountToolbar, type Part, type Toolbar } from "./toolbar.ts";
import {
  DEFAULT_TOOL_NAMES,
  findTool,
  resolveTools,
  type ToolDef,
  type ToolName,
} from "./tools.ts";
import { mountZoomButton, type ZoomButton } from "./zoom-bar.ts";

export type { DrawingApp, DrawingAppOptions };

const FALLBACK = { width: 800, height: 600 };

export const SAVE_DELAY_MS = 300;

const LAYERS_ICON = () => createSvgIcon("m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5");

const NOT_LOADED_WORDS = {
  en: "Could not load this part. Try again.",
  ja: "この部分を読み込めませんでした。もう一度試してください",
};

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
    const { shapes } = withPathsOnly(sceneFromData(saved));
    return new Map(Object.entries(shapes as Record<string, ShapeData>));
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
  const e = el(tag, className);
  parent?.append(e);
  return e;
}

function check(ok: boolean, message: string, Kind: ErrorConstructor = TypeError): void {
  if (!ok) throw new Kind(`mountDrawingApp: ${message}`);
}

function checkTheme(value: unknown): void {
  check(
    value === "auto" || value === "light" || value === "dark",
    'theme must be "auto", "light" or "dark"',
  );
}

function checkPositiveOpt(field: string, value: unknown): void {
  if (value === undefined) return;
  check(typeof value === "number", `${field} must be a number`);
  check(
    Number.isFinite(value) && (value as number) > 0,
    `${field} must be a finite number greater than 0`,
    RangeError,
  );
}

function checkColorOpt(field: string, value: unknown): void {
  if (value === undefined) return;
  check(typeof value === "string", `${field} must be a string`);
  check((value as string).length <= 200, `${field} must be at most 200 characters`, RangeError);
}

export function validateAppOptions(options: DrawingAppOptions, tools: readonly ToolDef[]): void {
  const {
    fit = "contain",
    scrollBeyond,
    theme = "auto",
    lang = "en",
    shortcuts = true,
    export: exported = true,
    insertImage = true,
    trace = true,
    animate,
    colors = false,
    lineWidths = false,
    tool,
  } = options;
  check(
    fit === "contain" || fit === "width" || fit === "auto",
    'fit must be "contain", "width" or "auto"',
  );
  if (scrollBeyond !== undefined) {
    check(fit === "contain", 'scrollBeyond requires fit: "contain"');
    check(
      typeof scrollBeyond === "object" && scrollBeyond !== null,
      "scrollBeyond must be an object with width and height",
    );
    checkPositiveOpt("scrollBeyond.width", scrollBeyond.width ?? null);
    checkPositiveOpt("scrollBeyond.height", scrollBeyond.height ?? null);
  }
  checkTheme(theme);
  check(lang === "en" || lang === "ja", 'lang must be "en" or "ja"');
  check(
    typeof shortcuts === "boolean" || shortcuts === "window",
    'shortcuts must be a boolean or "window"',
  );
  check(
    typeof exported === "boolean" ||
      (Array.isArray(exported) && exported.every((output) => OUTPUTS.includes(output))),
    'export must be a boolean or an array of "copy" / "share" / "png" / "svg"',
  );
  check(typeof insertImage === "boolean", "insertImage must be a boolean");
  check(
    typeof trace === "boolean" || typeof trace === "function",
    "trace must be a boolean or a function",
  );
  check(
    animate === undefined || typeof animate === "function",
    "animate must be the animate of path2draw/animate",
  );
  check(colors === false || Array.isArray(colors), "colors must be an array or false");
  check(lineWidths === false || Array.isArray(lineWidths), "lineWidths must be an array or false");
  for (const item of lineWidths || []) {
    checkPositiveOpt("lineWidths", typeof item === "object" && item !== null ? item.value : item);
  }
  checkPositiveOpt("width", options.width);
  checkPositiveOpt("height", options.height);
  checkPositiveOpt("lineWidth", options.lineWidth);
  checkColorOpt("color", options.color);
  if (options.fill !== null) checkColorOpt("fill", options.fill);
  checkColorOpt("background", options.background);
  check(
    tool === undefined || (typeof tool === "string" && !!findTool(tools, tool)),
    `no tool has the id "${String(tool)}"`,
  );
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

/**
 * The size of the paper when one of `width` and `height` is left out: that one is as long as the
 * room the app leaves for it, which an app that is there only for a moment tells.
 */
function sizeFromTheRoom(
  container: Element,
  options: DrawingAppOptions,
  tools: ToolDef[],
): { width: number; height: number } {
  const { data: _data, storageKey: _storageKey, onChange: _onChange, ...rest } = options;
  const { width = FALLBACK.width, height = FALLBACK.height } = options;
  const app = mount(container, { ...rest, width, height }, tools);
  const stage = container.lastElementChild?.querySelector(".p2d-app-stage") as HTMLElement;
  (stage.querySelector("canvas") as HTMLCanvasElement).hidden = true;
  const room = stage.getBoundingClientRect();
  app.destroy();
  return {
    width: options.width ?? (Math.round(room.width) || width),
    height: options.height ?? (Math.round(room.height) || height),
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
    animate,
  } = options;
  let currentTheme: "auto" | "light" | "dark" = options.theme ?? "auto";
  const { fileName = "drawing" } = options;
  const outputs = possibleOutputs(exported === true ? OUTPUTS : exported || [], fileName);
  const on: Record<Slot, boolean> = {
    history: undo || clear,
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
  let editor: StartedEditor | undefined;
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
      zoom: zoom || infinite ? zoomGesturesWith({}, () => rest.now()?.startResize) : null,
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
    } else if (!drawing) {
      let { width, height } = options;
      if (width === undefined || height === undefined) {
        root.remove();
        ({ width, height } = sizeFromTheRoom(container, options, tools));
        container.append(root);
      }
      drawing = draw(canvas, { ...drawOptionsOf(false), width, height });
    }

    const mountedDrawing = drawing;
    const infinite = isInfinite(mountedDrawing);
    const givenNoSize = options.width === undefined && options.height === undefined && !image;
    if (givenNoSize && infinite && (options.fit !== undefined || scrollBeyond !== undefined)) {
      throw new RangeError(
        "mountDrawingApp: fit and scrollBeyond need a paper: give width and height, or leave them out on an infinite canvas",
      );
    }
    if (infinite) shown = drawing;
    const picture = infinite ? undefined : image;

    if (picture) {
      shown = mountedDrawing;
      mountedDrawing.redraw();
    }

    const mountedEditor = startEditor(mountedDrawing, {
      tools,
      colors: colors === false ? [] : colors,
      widths: lineWidths === false ? [] : lineWidths,
      tool: options.tool,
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

    let mounted: RestOfTheApp | undefined;
    const isConverting = () => !!mounted?.isConverting;
    const floating =
      infinite && paintPopover
        ? floatOver(root, stage, mountedDrawing, () => mounted?.followTheBars())
        : undefined;
    if (floating) stops.push(floating.destroy);
    const room = () => floating?.room() ?? wholeCanvas(canvas.getBoundingClientRect());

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
      mounted?.keepTheSelectionBesideTheSheet();
    };

    const side = on.layers ? layout.box("layers") : undefined;
    const toggle = element("button", "p2d-button p2d-app-toggle");
    if (side) {
      side.id = `${id}-layers`;
      side.hidden = true;
      toggle.type = "button";
      toggle.setAttribute("aria-label", labels.layers);
      toggle.setAttribute("aria-controls", side.id);
      toggle.setAttribute("aria-expanded", "false");
      toggle.title = labels.layers;
      element("span", "p2d-icon", toggle).append(LAYERS_ICON());
    }
    let exportButton: ExportButton | undefined;
    let zoomButton: ZoomButton | undefined;
    let toolbar: Toolbar | undefined;
    let toolbarBox: HTMLElement | undefined;
    const mounters: Partial<Record<Slot, (box: HTMLElement) => Part>> = {
      history: (box) =>
        mountHistory(box, mountedEditor, {
          undo,
          clear,
          confirmClear: options.confirmClear,
          onClear: () => notice?.show(),
        }),
      zoom: (box) => {
        zoomButton = mountZoomButton(box, mountedEditor);
        return zoomButton;
      },
      insert: (box) =>
        mountInsertImage(box, mountedEditor, (pictures, signal) => insertImages(pictures, signal)),
      ...(playback && {
        play: (box) => mountPlay(box, mountedEditor, playback, () => disabledByThePage),
      }),
      export: (box) => {
        exportButton = mountExportButton(box, mountedEditor, outputs);
        return exportButton;
      },
      layersButton: (box) => {
        box.append(toggle);
        return { element: toggle, destroy: () => toggle.remove() };
      },
      toolbar: (box) => {
        toolbarBox = box;
        toolbar = mountToolbar(box, mountedEditor);
        return { element: box, destroy: () => toolbar?.destroy() };
      },
    };
    let notice: ClearNotice | undefined;
    const addNotice = () => {
      const added = mountClearNotice(stage, mountedEditor, () => mounted?.placeSelectionBar());
      parts.push(added);
      notice = added;
      return added;
    };
    if (clear || insertImage || on.export || storageKey !== undefined || options.trace !== false) {
      addNotice();
    }
    for (const slot of layout.slots) {
      const part = mounters[slot]?.(layout.box(slot));
      if (part) parts.push(part);
    }
    let paint: PaintButton | undefined;
    if (paintPopover && (on.palette || on.widths)) {
      root.dataset.p2dPaint = "popover";
      paint = mountPaintButton(layout.box(on.palette ? "palette" : "widths"), mountedEditor);
      parts.push(paint);
    }
    const keys = shortcuts === false ? null : shortcuts === "window" ? window : root;

    let isOnTheScreen = false;
    const addScrollBars = () => {
      if (infinite || !isOnTheScreen) return;
      if (scrollBeyond) mounted?.addScrollBars(["y", "x"]);
      else if (fit !== "contain") mounted?.addScrollBars(["y"]);
    };
    const mountRest = (code: Rest) => {
      if (mounted || destroyed) return;
      mounted = code.mountRest({
        id,
        root,
        layout,
        stage,
        canvas,
        side,
        toggle,
        editor: mountedEditor,
        options,
        keys,
        floating,
        notice,
        zoomButton,
        paintButton: paint,
        boxOf: (slot) => (on[slot] ? layout.box(slot) : undefined),
        playback,
        room,
        exportButton,
        outputs,
        fileName,
        picture,
        toolbar(renew) {
          if (renew) {
            toolbar?.destroy();
            toolbar = mountToolbar(toolbarBox as HTMLElement, mountedEditor);
          }
          return toolbar as Toolbar;
        },
      });
      parts.push({ element: root, destroy: mounted.destroy });
      addScrollBars();
    };
    const loadRest = () =>
      rest.load().then(
        (code) => {
          mountRest(code);
          return true;
        },
        () => false,
      );
    const tellNotLoaded = () =>
      (notice ?? addNotice()).show(NOT_LOADED_WORDS[options.lang ?? "en"]);
    const load = async () => {
      const isThere = await loadRest();
      if (!isThere && !destroyed) tellNotLoaded();
      return isThere;
    };
    const whenMounted = (run: (app: RestOfTheApp) => void): void => {
      if (mounted) run(mounted);
      else void load().then(() => mounted && !destroyed && run(mounted));
    };
    const insertImages: InsertImages = (pictures, signal) =>
      whenMounted((app) => app.insertImages(pictures, signal));
    const restIsThere = rest.now();
    if (restIsThere) mountRest(restIsThere);
    else {
      const waiting = [
        side && toggle,
        paint?.element,
        exportButton?.trigger,
        zoomButton?.trigger,
        ...root.querySelectorAll<HTMLButtonElement>(".p2d-tool-more"),
      ];
      for (const button of waiting) {
        if (button) pressWhenReady(button, () => !!mounted, load);
      }
      listen(mountedEditor, NOT_LOADED, tellNotLoaded);
      if (paintPopover) stops.push(whenIdle(loadRest));
      else void loadRest();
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
    const followRoom = () => {
      if (!infinite) {
        mountedDrawing.changeCanvas({
          fit: fitTheRoom(mountedDrawing.width, mountedDrawing.height),
        });
        followPaper();
      }
      mounted?.syncScrollBars();
      mounted?.placeSelectionBar();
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

    isOnTheScreen = true;
    addScrollBars();
    stops.push(
      mountedDrawing.onChange((change) => {
        if (change.view) mounted?.placeSelectionBar();
      }),
    );
    const observer = new ResizeObserver(followRoom);
    observer.observe(stage);
    stops.push(() => observer.disconnect());
    stops.push(watchRoom(root));
    floating?.watch();

    if (keys) {
      stops.push(
        bindShortcuts(
          mountedEditor,
          keys,
          (run) => whenMounted((app) => run(app.commands)),
          (...key) => {
            if (mounted) return mounted.scrollByKey(...key);
            void loadRest().then(() => mounted?.scrollByKey(...key));
            return false;
          },
          {
            undo,
            zoom,
            onlyZooms: isConverting,
          },
        ),
      );
    }
    if (playback) {
      const stopOnEscape = (event: Event) => {
        if (!(event instanceof KeyboardEvent) || event.key !== "Escape") return;
        if (event.isComposing || !(playback.playing || playback.previewing)) return;
        event.preventDefault();
        playback.stop();
      };
      const inside = keys ?? root;
      inside.addEventListener("keydown", stopOnEscape, { capture: true });
      stops.push(() => inside.removeEventListener("keydown", stopOnEscape, { capture: true }));
    }
    if (insertImage) stops.push(bindImageInput(keys ?? root, root, insertImages, isConverting));

    const update = () => {
      hint.hidden =
        picture !== undefined || mountedDrawing.shapes.length > 0 || mountedDrawing.active;
      canvas.dataset.tool = mountedEditor.tool;
    };
    stops.push(mountedEditor.watch(update));
    for (const type of ["pointerdown", "pointerup", "pointercancel"]) listen(canvas, type, update);
    listen(canvas, "pointerdown", () => {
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
        if (disabledByThePage) playback?.stop();
        followPlayback();
      },
      get theme() {
        return currentTheme;
      },
      set theme(value: "auto" | "light" | "dark") {
        checkTheme(value);
        applyTheme(value);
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
