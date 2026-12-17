import type { Editor } from "./editor.ts";
import { onTheView, scrollOnPaper, takesText } from "./shortcuts.ts";
import type { Part } from "./toolbar.ts";

const PAGE_KEYS_SCROLL_THIS_SHARE_OF_THE_VIEW = 0.9;
const SMALLEST_THUMB = 24;

export interface ScrollBar extends Part {
  sync(): void;
}

export function mountScrollBar(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  editor: Editor,
  axis: "x" | "y",
  keys: HTMLElement | Window | null,
): ScrollBar {
  const { drawing } = editor;
  const horizontal = axis === "x";
  const length = horizontal ? "width" : "height";
  const startEdge = horizontal ? "left" : "top";
  const clientPosition = horizontal ? "clientX" : "clientY";
  const element = document.createElement("div");
  element.className = "p2d-scroll";
  element.dataset.axis = axis;
  element.setAttribute("aria-hidden", "true");
  element.hidden = true;
  const thumb = document.createElement("div");
  thumb.className = "p2d-scroll-thumb";
  element.append(thumb);

  const shown = () => {
    const box = canvas.getBoundingClientRect();
    const start = drawing.pointOf({ clientX: box.left, clientY: box.top })[axis];
    const end = drawing.pointOf({
      clientX: horizontal ? box.right : box.left,
      clientY: horizontal ? box.top : box.bottom,
    })[axis];
    const visible = end - start;
    return { start, visible, unitsPerPixel: box[length] > 0 ? visible / box[length] : 0 };
  };
  const measure = (view = shown()) => {
    const track = horizontal ? element.clientWidth : element.clientHeight;
    const size = Math.min(
      track,
      Math.max(SMALLEST_THUMB, (view.visible / drawing[length]) * track),
    );
    return { ...view, room: drawing[length] - view.visible, free: track - size, size };
  };

  const theWholePaperIsShownAtZoomOne = () => stage.dataset.p2dFit === "contain";
  const sync = () => {
    const view = shown();
    const overflow = drawing[length] - view.visible;
    element.hidden =
      theWholePaperIsShownAtZoomOne() || !(horizontal ? overflow >= 0.5 : overflow > 0.5);
    stage.toggleAttribute(`data-p2d-scroll-${axis}`, !element.hidden);
    if (element.hidden) return;
    const { size, free, room } = measure(view);
    thumb.style[length] = `${size}px`;
    const startOnThePaperAlsoFromTheMargin = Math.max(0, Math.min(room, view.start));
    const offset = (startOnThePaperAlsoFromTheMargin / room) * free;
    thumb.style.transform = horizontal ? `translateX(${offset}px)` : `translateY(${offset}px)`;
  };

  const scrollThumbTo = (position: number) => {
    const { start, free, room, unitsPerPixel } = measure();
    if (free <= 0 || unitsPerPixel <= 0) return;
    const next = (Math.max(0, Math.min(free, position)) / free) * room;
    const delta = (next - start) / unitsPerPixel;
    drawing.changeCanvas({ scrollBy: { x: horizontal ? delta : 0, y: horizontal ? 0 : delta } });
  };

  let grab: { id: number; offset: number } | null = null;
  const down = (e: PointerEvent) => {
    if (editor.disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    const bar = element.getBoundingClientRect();
    const box = thumb.getBoundingClientRect();
    const position = e[clientPosition];
    const start = box[startEdge];
    const onThumb = position >= start && position <= start + box[length];
    const offset = onThumb ? position - start : box[length] / 2;
    if (!onThumb) scrollThumbTo(position - bar[startEdge] - offset);
    grab = { id: e.pointerId, offset };
    try {
      element.setPointerCapture(e.pointerId);
    } catch {
      // A synthetic pointer cannot be captured
    }
  };
  const move = (e: PointerEvent) => {
    if (grab?.id !== e.pointerId) return;
    scrollThumbTo(e[clientPosition] - element.getBoundingClientRect()[startEdge] - grab.offset);
  };
  const up = (e: PointerEvent) => {
    if (grab?.id === e.pointerId) grab = null;
  };

  const onKey = (event: Event) => {
    if (!(event instanceof KeyboardEvent)) return;
    if (event.defaultPrevented || event.isComposing || editor.disabled) return;
    if (theWholePaperIsShownAtZoomOne()) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const origin = event.composedPath()[0];
    if (!keys || takesText(origin) || !onTheView(keys, origin)) return;
    const { unitsPerPixel } = shown();
    if (unitsPerPixel <= 0) return;
    const page = PAGE_KEYS_SCROLL_THIS_SHARE_OF_THE_VIEW * canvas.getBoundingClientRect().height;
    const all = drawing.height / unitsPerPixel;
    const dy = { PageUp: -page, PageDown: page, Home: -all, End: all }[event.key];
    if (dy !== undefined && scrollOnPaper(drawing, canvas, 0, dy)) event.preventDefault();
  };

  element.addEventListener("pointerdown", down);
  element.addEventListener("pointermove", move);
  element.addEventListener("pointerup", up);
  element.addEventListener("pointercancel", up);
  const stopView = drawing.onChange((change) => {
    if (change.view) sync();
  });
  keys?.addEventListener("keydown", onKey);
  const observer = new ResizeObserver(sync);
  observer.observe(canvas);
  stage.append(element);
  sync();

  return {
    element,
    sync,
    destroy() {
      observer.disconnect();
      keys?.removeEventListener("keydown", onKey);
      stopView();
      element.remove();
    },
  };
}
