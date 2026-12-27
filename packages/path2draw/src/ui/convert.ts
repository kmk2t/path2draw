import type { ShapeDraft } from "../index.ts";
import { DEFAULT_SELECTION_COLOR, onPaint, toolEnvOf } from "../pointer/internals.ts";
import type { DrawingAppOptions, TraceImageOptions } from "../publicInterface.ts";
import { BESIDE_A_BAR_CSS_PX, type Edges } from "./clear-room.ts";
import { el } from "./color-control.ts";
import { inkBox } from "./drawn.ts";
import type { Editor } from "./editor.ts";
import { focusOnce } from "./focus.ts";
import { carryOverToNearest, colorsToShowByArea, recolor } from "./found-colors.ts";
import { activeElementOf, isShown } from "./popup.ts";
import { planReplacement, type Replacement } from "./replace-image.ts";
import { unitsPerPixelOf } from "./shortcuts.ts";
import type { Part } from "./toolbar.ts";

const SETTLED_MS = 150;
const TAKES_LONG_MS = 200;
const FRAME_DASH_CSS_PX = 4;

type Method = Exclude<TraceImageOptions["method"], "areas" | undefined>;
const FIRST_METHOD: Method = "lineart";
const FIRST_COLORS: Record<Method, number> = { lineart: 6, cutout: 6, photo: 8 };
const FIRST_DETAIL_PERCENT = 50;

export interface ConvertOptions {
  trace: Exclude<DrawingAppOptions["trace"], boolean | undefined>;
  id: string;
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  keys: HTMLElement | Window;
  uncoveredCanvas?: (() => Edges) | undefined;
  onToggle(): void;
}

export interface ConvertPanel extends Part {
  readonly isOpen: boolean;
  open(opener: HTMLElement): void;
  bringImageIntoView(): void;
}

interface Session {
  readonly id: string;
  readonly opener: HTMLElement;
  readonly tool: Editor["drawing"]["tool"];
  src: string;
  picture?: HTMLImageElement | undefined;
  run: AbortController;
  drafts?: readonly ShapeDraft[] | undefined;
  colors: readonly string[];
  ready?: boolean;
  replacement?: Replacement | undefined;
}

export function mountConvert(
  container: HTMLElement,
  editor: Editor,
  options: ConvertOptions,
): ConvertPanel {
  const { drawing, labels } = editor;
  const { root, canvas } = options;
  const element = el("div", "p2d-convert");
  element.hidden = true;
  element.setAttribute("role", "dialog");
  element.setAttribute("aria-modal", "true");
  const title = el("div", "p2d-convert-title", labels.convertToShapes);
  title.id = `${options.id}-convert`;
  element.setAttribute("aria-labelledby", title.id);

  const slider = (
    name: string,
    range: { min: number; max: number; step: number },
    textOf: (value: number) => string,
    onSlide?: () => void,
  ) => {
    const input = el("input", "p2d-width-range");
    input.type = "range";
    input.id = `${title.id}-${name}`;
    for (const key of ["min", "max", "step"] as const) input[key] = String(range[key]);
    const label = el("label", undefined, name);
    label.htmlFor = input.id;
    const shown = el("span");
    shown.setAttribute("aria-hidden", "true");
    const show = () => {
      const text = textOf(input.valueAsNumber);
      shown.textContent = text;
      input.setAttribute("aria-valuetext", text);
    };
    const row = el("div", "p2d-convert-row");
    row.append(label, input, shown);
    element.append(row);
    input.addEventListener("input", () => {
      show();
      onSlide?.();
      if (session) trace(session, SETTLED_MS);
    });
    return {
      input,
      row,
      set(value: number) {
        input.value = String(value);
        show();
      },
    };
  };
  const namedList = (kind: string, name: string, role: string, className: string) => {
    const row = el("div", "p2d-convert-row");
    const label = el("span", "p2d-convert-name", name);
    label.id = `${title.id}-${kind}`;
    const list = el("div", className);
    list.setAttribute("role", role);
    list.setAttribute("aria-labelledby", label.id);
    row.append(label, list);
    element.append(row);
    return { row, list, id: label.id };
  };
  element.append(title);
  let method = FIRST_METHOD;
  let isColorCountPicked = false;
  let changed = new Map<string, string>();
  const methods = namedList("method", labels.traceMethod, "radiogroup", "p2d-seg");
  const radios = (
    [
      ["lineart", labels.traceLineart],
      ["cutout", labels.traceCutout],
      ["photo", labels.tracePhoto],
    ] as const satisfies readonly (readonly [Method, string])[]
  ).map(([value, text]) => {
    const item = el("label", "p2d-seg-item");
    const radio = el("input", "p2d-radio");
    radio.type = "radio";
    radio.name = methods.id;
    radio.value = value;
    item.append(radio, el("span", "p2d-seg-face", text));
    methods.list.append(item);
    radio.addEventListener("change", () => {
      pickMethod(value);
      if (!session) return;
      forgetChangedColors(session);
      trace(session, 0);
    });
    return radio;
  });
  const checkedRadio = () => radios.find((radio) => radio.checked) as HTMLInputElement;
  const colors = slider(
    labels.traceColors,
    { min: 2, max: 16, step: 1 },
    (count) => labels.colorCount.replace("{count}", String(count)),
    () => {
      isColorCountPicked = true;
      if (session) forgetChangedColors(session);
    },
  );
  const found = namedList("found", labels.colors, "group", "p2d-convert-colors");
  const detail = slider(labels.detail, { min: 0, max: 100, step: 10 }, (percent) => `${percent}%`);
  const pickMethod = (picked: Method) => {
    method = picked;
    for (const radio of radios) radio.checked = radio.value === picked;
    if (!isColorCountPicked) colors.set(FIRST_COLORS[picked]);
    for (const { row } of [colors, detail]) row.hidden = picked === "cutout";
    // the colors that were found: a row with nothing in it until the first ones are there
    found.row.hidden = picked === "cutout" || found.list.children.length === 0;
  };
  const status = el("p", "p2d-convert-status");
  status.setAttribute("role", "status");
  const button = (text: string, click: () => void) => {
    const made = el("button", "p2d-button p2d-convert-button", text);
    made.type = "button";
    made.addEventListener("click", click);
    return made;
  };
  const cancelButton = button(labels.cancel, () => cancel());
  const convertButton = button(labels.convert, () => convert());
  const end = el("div", "p2d-convert-end");
  end.append(status, cancelButton, convertButton);
  element.append(end);
  container.append(element);

  let session: Session | undefined;
  let settled: ReturnType<typeof setTimeout> | undefined;
  let slow: ReturnType<typeof setTimeout> | undefined;

  const say = (text: string) => {
    if (status.textContent !== text) status.textContent = text;
  };
  const setReady = (at: Session, ready: boolean) => {
    at.ready = ready;
    convertButton.setAttribute("aria-disabled", String(!ready));
  };
  const hold = (patches: Replacement["preview"]) => toolEnvOf(drawing)?.holdDraft?.(patches);

  const preview = (at: Session) => {
    const { picture, drafts } = at;
    if (!picture || !drafts) return;
    const pixels = { width: picture.naturalWidth, height: picture.naturalHeight };
    at.replacement = planReplacement(drawing, at.id, pixels, recolor(drafts, changed));
    hold(at.replacement?.preview ?? []);
  };

  const colorInputs = () => [...found.list.children] as HTMLInputElement[];
  const addColorInput = (n: number) => {
    const input = el("input", "p2d-custom");
    input.type = "color";
    input.setAttribute("aria-label", `${labels.colors} ${n + 1}`);
    input.addEventListener("input", () => {
      const hex = session?.colors[n];
      if (!session || !hex) return;
      changed.set(hex, input.value);
      preview(session);
    });
    input.addEventListener("focus", () =>
      input.scrollIntoView({ block: "nearest", inline: "nearest" }),
    );
    found.list.append(input);
    return input;
  };
  const showColors = (hexes: readonly string[]) => {
    const inputs = colorInputs();
    const focused = activeElementOf(found.list);
    for (const [n, hex] of hexes.entries()) {
      (inputs[n] ?? addColorInput(n)).value = changed.get(hex) ?? hex;
    }
    const extra = inputs.slice(hexes.length);
    for (const input of extra) input.remove();
    if (extra.some((input) => input === focused)) (colorInputs().at(-1) ?? checkedRadio()).focus();
  };
  const setColors = (at: Session, hexes: readonly string[]) => {
    at.colors = hexes;
    found.row.hidden = hexes.length === 0;
    showColors(hexes);
  };
  const forgetChangedColors = (at: Session) => {
    if (changed.size === 0) return;
    changed.clear();
    showColors(at.colors);
    preview(at);
  };

  const trace = (at: Session, delay: number) => {
    at.run.abort();
    clearTimeout(settled);
    clearTimeout(slow);
    at.run = new AbortController();
    const { signal } = at.run;
    setReady(at, false);
    slow = setTimeout(() => say(labels.converting), TAKES_LONG_MS);
    const finish = (text: string) => {
      clearTimeout(slow);
      say(text);
    };
    const showTheImage = (why: string) => {
      at.drafts = undefined;
      at.replacement = undefined;
      setColors(at, []);
      hold([]);
      finish(why);
    };
    const run = async () => {
      try {
        if (!at.picture) {
          const picture = new Image();
          picture.src = at.src;
          await picture.decode();
          if (signal.aborted) return;
          at.picture = picture;
        }
        const drafts = await options.trace(at.picture, {
          method,
          colors: colors.input.valueAsNumber,
          detail: detail.input.valueAsNumber / 100,
          signal,
        });
        if (signal.aborted) return;
        if (drafts.length === 0) {
          showTheImage(labels.onlyBackground);
          return;
        }
        const { naturalWidth: width, naturalHeight: height } = at.picture;
        const hexes = method === "cutout" ? [] : colorsToShowByArea(drafts, { width, height });
        changed = carryOverToNearest(changed, hexes);
        at.drafts = drafts;
        preview(at);
        setColors(at, hexes);
        const isOnlyImages = drafts.every((draft) => draft.image);
        const count = isOnlyImages ? labels.imageCount : labels.shapeCount;
        finish(count.replace("{count}", String(drafts.length)));
        setReady(at, true);
      } catch {
        if (!signal.aborted) showTheImage(labels.imageFailed);
      }
    };
    if (delay > 0) settled = setTimeout(run, delay);
    else void run();
  };

  const close = (): Session | undefined => {
    const at = session;
    if (!at) return undefined;
    session = undefined;
    at.run.abort();
    clearTimeout(settled);
    clearTimeout(slow);
    hold([]);
    const nobodyTookTheTool = drawing.tool === null && !editor.disabled;
    if (nobodyTookTheTool) drawing.tool = at.tool;
    const hadFocus = root.contains(activeElementOf(root));
    element.hidden = true;
    container.removeAttribute("data-p2d-convert");
    options.onToggle();
    if (hadFocus) focusOnce(canvas);
    return at;
  };
  const cancel = () => {
    const opener = close()?.opener;
    if (opener && isShown(opener)) opener.focus({ preventScroll: true });
  };
  const convert = () => {
    if (!session?.ready) return;
    const { replacement } = session;
    close();
    if (!replacement) return;
    replacement.write();
    drawing.select(replacement.ids);
    focusOnce(canvas);
  };

  const imageOf = (at: Session) => drawing.shapes.find((shape) => shape.id === at.id);
  const follow = () => {
    if (!session) return;
    const { ids } = drawing.selection;
    const src = imageOf(session)?.image?.src;
    const isStillPicked = ids.length === 1 && ids[0] === session.id && src !== undefined;
    if (editor.disabled || drawing.tool !== null || !isStillPicked) close();
    else if (src !== session.src) {
      session.src = src;
      session.picture = undefined;
      session.drafts = undefined;
      hold([]);
      trace(session, 0);
    } else preview(session);
  };

  const bringImageIntoView = (moved = false) => {
    const box = session && inkBox([imageOf(session)].filter((shape) => shape !== undefined));
    if (!box || !options.uncoveredCanvas) return;
    const { left, top, right, bottom } = options.uncoveredCanvas();
    const onTheCanvas = () => {
      const view = canvas.getBoundingClientRect();
      const from = drawing.pointOf({ clientX: view.left, clientY: view.top });
      const units = unitsPerPixelOf(drawing, canvas);
      const [x, y] = [(box.x - from.x) / units, (box.y - from.y) / units];
      return { x, y, right: x + box.width / units, bottom: y + box.height / units };
    };
    const at = onTheCanvas();
    const view = canvas.getBoundingClientRect();
    const panel = container.getBoundingClientRect();
    const isUnderThePanel =
      at.right > panel.left - view.left &&
      at.x < panel.right - view.left &&
      at.bottom > panel.top - view.top &&
      at.y < panel.bottom - view.top;
    if (!isUnderThePanel && !moved) return;
    const beside = BESIDE_A_BAR_CSS_PX;
    const [width, height] = [right - left - 2 * beside, bottom - top - 2 * beside];
    const shrink = Math.min(width / (at.right - at.x), height / (at.bottom - at.y));
    if (shrink < 1) drawing.changeCanvas({ zoom: drawing.view.zoom * shrink });
    const { x, y, right: farX, bottom: farY } = onTheCanvas();
    const into = (start: number, end: number, from: number, to: number) =>
      start < from + beside ? start - from - beside : Math.max(0, end - to + beside);
    drawing.changeCanvas({
      scrollBy: { x: into(x, farX, left, right), y: into(y, farY, top, bottom) },
    });
  };

  const paintFrame = (ctx: CanvasRenderingContext2D, unitsPerPixel: number) => {
    const shape = session && imageOf(session);
    if (!shape?.image) return;
    const { width, height } = shape.image;
    ctx.save();
    const upright = ctx.getTransform();
    ctx.transform(...(shape.transform ?? ([1, 0, 0, 1, 0, 0] as const)));
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.setTransform(upright);
    ctx.strokeStyle = DEFAULT_SELECTION_COLOR;
    ctx.lineWidth = unitsPerPixel;
    ctx.setLineDash([FRAME_DASH_CSS_PX * unitsPerPixel, FRAME_DASH_CSS_PX * unitsPerPixel]);
    ctx.stroke();
    ctx.restore();
  };

  const onKeyDown = (event: Event) => {
    if (!session || !(event instanceof KeyboardEvent) || event.isComposing) return;
    const origin = event.composedPath()[0];
    const isOfTheApp =
      origin === document.body || (origin instanceof Node && root.contains(origin));
    if (!isOfTheApp) return;
    if (event.key === "Tab") {
      const stops = [
        checkedRadio(),
        colors.input,
        ...colorInputs(),
        detail.input,
        cancelButton,
        convertButton,
      ].filter(isShown);
      const at = stops.indexOf(origin as (typeof stops)[number]);
      const step = event.shiftKey ? (at < 0 ? 0 : -1) : 1;
      stops.at((at + step) % stops.length)?.focus();
    } else if (event.key === "Escape") cancel();
    else if (event.key === "Enter") {
      const opensAndStillHeldDown = event.repeat;
      if (origin === cancelButton) cancel();
      else if (!opensAndStillHeldDown) convert();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };
  options.keys.addEventListener("keydown", onKeyDown, { capture: true });
  const stops = [
    () => options.keys.removeEventListener("keydown", onKeyDown, { capture: true }),
    onPaint(drawing, paintFrame),
    editor.watch(follow),
  ];

  return {
    element,
    get isOpen() {
      return session !== undefined;
    },
    open(opener) {
      const [shape] = drawing.selection.shapes;
      if (session || editor.disabled || !shape?.image) return;
      const { tool } = drawing;
      drawing.tool = null;
      isColorCountPicked = false;
      pickMethod(FIRST_METHOD);
      detail.set(FIRST_DETAIL_PERCENT);
      changed.clear();
      found.list.replaceChildren();
      say("");
      session = {
        id: shape.id,
        src: shape.image.src,
        opener,
        tool,
        run: new AbortController(),
        colors: [],
      };
      element.hidden = false;
      container.toggleAttribute("data-p2d-convert", true);
      checkedRadio().focus({ preventScroll: true });
      const corner = () => drawing.pointOf({ clientX: 0, clientY: 0 });
      const before = corner();
      options.onToggle();
      const after = corner();
      const theBarsMovedTheView = before.x !== after.x || before.y !== after.y;
      bringImageIntoView(theBarsMovedTheView);
      trace(session, 0);
      drawing.redraw();
    },
    bringImageIntoView: () => bringImageIntoView(),
    destroy() {
      for (const stop of stops) stop();
      close();
      element.remove();
    },
  };
}
