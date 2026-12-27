import type { DrawingAppDialogOptions, DrawingAppDialogResult } from "../publicInterface.ts";
import {
  type DrawingApp,
  element,
  isAnotherTabsSave,
  mountDrawingApp,
  savedText,
  validateAppOptions,
  withImageSize,
} from "./app.ts";
import css from "./dialog.css?inline";
import { drawingPng } from "./export.ts";
import { injectStyle } from "./inject-style.ts";
import { resolveLabels } from "./labels.ts";
import { drawingSvg } from "./playback.ts";
import { activeElementOf } from "./popup.ts";
import { DEFAULT_TOOL_NAMES, resolveTools } from "./tools.ts";

export type { DrawingAppDialogOptions, DrawingAppDialogResult };

const GAP = 8;
const MARGIN = 16;

let dialogs = 0;
let current: Promise<DrawingAppDialogResult | null> | undefined;

function isOutside(box: HTMLElement, event: MouseEvent): boolean {
  if (event.target !== box) return false;
  const r = box.getBoundingClientRect();
  const { clientX: x, clientY: y } = event;
  return x < r.left || x > r.right || y < r.top || y > r.bottom;
}

function activeFocusOf(doc: Document, anchor?: Element): Element | null {
  if (anchor) {
    const fromAnchor = activeElementOf(anchor);
    if (fromAnchor) return fromAnchor;
  }
  let active = doc.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

interface SaveToPutBack {
  follow(event: Event): void;
  leave(): void;
  comeBack(event: Event): void;
  putBack(): void;
}

function saveToPutBack(key: string): SaveToPutBack | undefined {
  try {
    let text = localStorage.getItem(key);
    let left = text;
    return {
      follow(event) {
        if (isAnotherTabsSave(event, key)) text = event.newValue;
      },
      leave() {
        left = savedText(key);
      },
      comeBack(event) {
        const there = savedText(key);
        if ((event as PageTransitionEvent).persisted && there !== left) text = there;
      },
      putBack() {
        try {
          if (text === null) localStorage.removeItem(key);
          else localStorage.setItem(key, text);
        } catch {}
      },
    };
  } catch {
    return undefined;
  }
}

export function openDrawingAppDialog(
  options: DrawingAppDialogOptions = {},
): Promise<DrawingAppDialogResult | null> {
  if (current !== undefined) return current;
  if (options.signal?.aborted) return Promise.resolve(null);
  current = new Promise<DrawingAppDialogResult | null>((resolve, reject) =>
    show(options, resolve, reject),
  ).finally(() => {
    current = undefined;
  });
  return current;
}

function show(
  options: DrawingAppDialogOptions,
  resolve: (result: DrawingAppDialogResult | null) => void,
  reject: (error: unknown) => void,
) {
  const { size = "full", anchor, title, confirmCancel, signal, ...appOptions } = options;
  if (size !== "full" && size !== "small") {
    throw new TypeError('openDrawingAppDialog: size must be "full" or "small"');
  }
  const sized = withImageSize(appOptions);
  validateAppOptions(sized, resolveTools(sized.tools ?? DEFAULT_TOOL_NAMES));
  const labels = resolveLabels(options.lang, options.labels);
  const doc = document;
  const html = doc.documentElement;
  const anchorRoot = anchor?.getRootNode();
  const mountHost = anchorRoot instanceof ShadowRoot ? anchorRoot : doc.body;
  injectStyle(mountHost === doc.body ? doc.body : (anchor as Element), css);

  const id = `p2d-dialog-${++dialogs}`;
  const dialog = element("dialog", "p2d-root p2d-dialog");
  dialog.dataset.size = size;
  if (options.theme && options.theme !== "auto") dialog.dataset.p2dTheme = options.theme;
  dialog.setAttribute("aria-labelledby", `${id}-title`);
  const bar = element("div", "p2d-dialog-bar", dialog);
  const cancel = element("button", "p2d-button p2d-dialog-cancel", bar);
  const heading = element("h1", "p2d-dialog-title", bar);
  const done = element("button", "p2d-button p2d-dialog-done", bar);
  const body = element("div", "p2d-dialog-body", dialog);
  for (const [button, text] of [
    [cancel, labels.cancel],
    [done, labels.done],
  ] as const) {
    button.type = "button";
    button.textContent = text;
  }
  heading.id = `${id}-title`;
  heading.textContent = title ?? labels.drawing;

  const before = activeFocusOf(doc, anchor);
  const stops: (() => void)[] = [];
  const listen = (target: EventTarget, type: string, listener: (event: Event) => void) => {
    target.addEventListener(type, listener);
    stops.push(() => target.removeEventListener(type, listener));
  };

  const place = () => {
    if (size !== "small" || !anchor?.isConnected) return;
    const box = dialog.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const right = html.clientWidth - MARGIN - box.width;
    const bottom = html.clientHeight - MARGIN - box.height;
    let top = a.bottom + GAP;
    if (top > bottom && a.top - GAP - box.height >= MARGIN) top = a.top - GAP - box.height;
    dialog.style.setProperty("--_p2d-x", `${Math.max(MARGIN, Math.min(a.left, right))}px`);
    dialog.style.setProperty("--_p2d-y", `${Math.max(MARGIN, Math.min(top, bottom))}px`);
    dialog.dataset.anchored = "";
  };

  mountHost.append(dialog);
  dialog.showModal();
  place();

  let app: DrawingApp;
  let settled = false;
  let saved: SaveToPutBack | undefined;
  const tearDown = () => {
    settled = true;
    for (const stop of stops.splice(0).reverse()) stop();
    app?.destroy();
    if (dialog.open) dialog.close();
    dialog.remove();
    (before as HTMLElement | null)?.focus?.({ preventScroll: true });
  };
  const finish = (result: DrawingAppDialogResult | null) => {
    if (settled) return;
    tearDown();
    if (result === null) saved?.putBack();
    resolve(result);
  };
  const fail = (error: unknown) => {
    if (settled) return;
    tearDown();
    reject(error);
  };

  try {
    app = mountDrawingApp(body, appOptions);
  } catch (error) {
    tearDown();
    throw error;
  }
  const { drawing } = app;
  if (appOptions.storageKey !== undefined) saved = saveToPutBack(appOptions.storageKey);
  if (saved) {
    listen(window, "storage", saved.follow);
    listen(window, "pagehide", saved.leave);
    listen(window, "pageshow", saved.comeBack);
  }
  const first =
    body.querySelector<HTMLElement>(".p2d-toolbar .p2d-radio:checked") ??
    body.querySelector<HTMLElement>(".p2d-app");
  first?.focus({ preventScroll: true });
  const start = JSON.stringify(drawing);

  let busy = false;
  let focusedBeforeBusy: Element | null = null;
  const setBusy = (value: boolean) => {
    busy = value;
    if (value) focusedBeforeBusy = activeElementOf(dialog);
    app.disabled = value;
    for (const button of [cancel, done]) {
      if (value) button.setAttribute("aria-disabled", "true");
      else button.removeAttribute("aria-disabled");
    }
    const active = activeElementOf(dialog);
    if (!value && focusedBeforeBusy instanceof HTMLElement && !dialog.contains(active)) {
      focusedBeforeBusy.focus({ preventScroll: true });
    }
  };

  // The question of the dialog itself, for a page that gives no confirmCancel
  let answer: ((discard: boolean) => void) | undefined;
  const ask = () =>
    new Promise<boolean>((resolveAnswer) => {
      const cover = element("div", "p2d-dialog-ask", dialog);
      const box = element("div", "p2d-dialog-ask-box", cover);
      const question = element("p", "p2d-dialog-ask-text", box);
      const buttons = element("div", "p2d-dialog-ask-buttons", box);
      const keep = element("button", "p2d-button p2d-dialog-keep", buttons);
      const discard = element("button", "p2d-button p2d-dialog-discard", buttons);
      box.setAttribute("role", "alertdialog");
      box.setAttribute("aria-modal", "true");
      box.setAttribute("aria-labelledby", `${id}-ask`);
      question.id = `${id}-ask`;
      question.textContent = labels.discardQuestion;
      for (const [button, text] of [
        [keep, labels.keepDrawing],
        [discard, labels.discard],
      ] as const) {
        button.type = "button";
        button.textContent = text;
      }
      bar.inert = true;
      body.inert = true;
      answer = (value) => {
        answer = undefined;
        bar.inert = false;
        body.inert = false;
        cover.remove();
        resolveAnswer(value);
      };
      keep.addEventListener("click", () => answer?.(false));
      discard.addEventListener("click", () => answer?.(true));
      cover.addEventListener("click", (event) => {
        event.stopPropagation();
        if (event.target === cover) answer?.(false);
      });
      keep.focus({ preventScroll: true });
    });
  const confirm = confirmCancel === false ? undefined : (confirmCancel ?? ask);

  const requestCancel = async () => {
    if (settled || busy) return;
    if (confirm && JSON.stringify(drawing) !== start) {
      setBusy(true);
      try {
        if (!(await confirm())) return;
      } catch (error) {
        fail(error);
        return;
      } finally {
        if (!settled) setBusy(false);
      }
    }
    finish(null);
  };

  const complete = async () => {
    if (settled || busy) return;
    setBusy(true);
    try {
      const data = drawing.toJSON();
      const svg = drawingSvg(drawing, options.animate);
      const empty = drawing.shapes.length === 0;
      const png = await drawingPng(drawing, options.backgroundImage);
      finish({ data, png, svg, empty });
    } catch (error) {
      fail(error);
    } finally {
      if (!settled) setBusy(false);
    }
  };

  listen(cancel, "click", () => void requestCancel());
  listen(done, "click", () => void complete());

  let escaping = false;
  listen(options.shortcuts === "window" ? window : dialog, "keydown", (event) => {
    if (!(event instanceof KeyboardEvent) || event.key !== "Escape") return;
    const handled = event.defaultPrevented || event.isComposing;
    event.preventDefault();
    escaping = true;
    setTimeout(() => {
      escaping = false;
    });
    if (answer) answer(false);
    else if (!handled) void requestCancel();
  });
  listen(dialog, "cancel", (event) => {
    event.preventDefault();
    if (!escaping) void requestCancel();
  });
  listen(dialog, "close", () => finish(null));

  if (size === "small") {
    let downOutside = false;
    listen(dialog, "pointerdown", (event) => {
      downOutside = event instanceof MouseEvent && isOutside(dialog, event);
    });
    listen(dialog, "click", (event) => {
      const both = downOutside && event instanceof MouseEvent && isOutside(dialog, event);
      downOutside = false;
      if (both) void requestCancel();
    });
    if (anchor) listen(window, "resize", place);
  }
  if (signal) listen(signal, "abort", () => finish(null));
}
