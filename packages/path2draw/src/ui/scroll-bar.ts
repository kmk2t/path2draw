import type { Drawing } from "../index.ts";
import type { Editor } from "./editor.ts";
import { onTheView, scrolled, takesText } from "./shortcuts.ts";
import type { Part } from "./toolbar.ts";

const PAGE_KEYS_SCROLL_THIS_SHARE_OF_THE_VIEW = 0.9;
const SMALLEST_THUMB = 24;

function shownOf(drawing: Drawing, canvas: HTMLCanvasElement) {
  const box = canvas.getBoundingClientRect();
  const yAt = (clientY: number) => drawing.pointOf({ clientX: box.left, clientY }).y;
  const top = yAt(box.top);
  const bottom = yAt(box.bottom);
  return { top, bottom, unitsPerPixel: box.height > 0 ? (bottom - top) / box.height : 0 };
}

export function mountScrollBar(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  editor: Editor,
  keys: HTMLElement | Window | null,
): Part {
  const { drawing } = editor;
  const element = document.createElement("div");
  element.className = "p2d-scroll";
  element.setAttribute("aria-hidden", "true");
  element.hidden = true;
  const thumb = document.createElement("div");
  thumb.className = "p2d-scroll-thumb";
  element.append(thumb);

  const measure = () => {
    const shown = shownOf(drawing, canvas);
    const visible = shown.bottom - shown.top;
    const track = element.clientHeight;
    const size = Math.min(track, Math.max(SMALLEST_THUMB, (visible / drawing.height) * track));
    return { ...shown, room: drawing.height - visible, free: track - size, size };
  };

  const sync = () => {
    const { bottom, top } = shownOf(drawing, canvas);
    element.hidden = !(drawing.fit === "width" && drawing.height - (bottom - top) > 0.5);
    if (element.hidden) return;
    const { size, free, room } = measure();
    thumb.style.height = `${size}px`;
    thumb.style.transform = `translateY(${room > 0 ? (top / room) * free : 0}px)`;
  };

  const scrollThumbTo = (y: number) => {
    const { top, free, room, unitsPerPixel } = measure();
    if (free <= 0 || unitsPerPixel <= 0) return;
    const next = (Math.max(0, Math.min(free, y)) / free) * room;
    drawing.panBy(0, (next - top) / unitsPerPixel);
  };

  let grab: { id: number; offset: number } | null = null;
  const down = (e: PointerEvent) => {
    if (editor.disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    const bar = element.getBoundingClientRect();
    const box = thumb.getBoundingClientRect();
    const onThumb = e.clientY >= box.top && e.clientY <= box.bottom;
    const offset = onThumb ? e.clientY - box.top : box.height / 2;
    if (!onThumb) scrollThumbTo(e.clientY - bar.top - offset);
    grab = { id: e.pointerId, offset };
    try {
      element.setPointerCapture(e.pointerId);
    } catch {
      // A synthetic pointer cannot be captured
    }
  };
  const move = (e: PointerEvent) => {
    if (grab?.id !== e.pointerId) return;
    scrollThumbTo(e.clientY - element.getBoundingClientRect().top - grab.offset);
  };
  const up = (e: PointerEvent) => {
    if (grab?.id === e.pointerId) grab = null;
  };

  const onKey = (event: Event) => {
    if (!(event instanceof KeyboardEvent)) return;
    if (event.defaultPrevented || event.isComposing || editor.disabled || drawing.fit !== "width") {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const origin = event.composedPath()[0];
    if (!keys || takesText(origin) || !onTheView(keys, origin)) return;
    const { unitsPerPixel } = shownOf(drawing, canvas);
    if (unitsPerPixel <= 0) return;
    const page = PAGE_KEYS_SCROLL_THIS_SHARE_OF_THE_VIEW * canvas.getBoundingClientRect().height;
    const all = drawing.height / unitsPerPixel;
    const dy = { PageUp: -page, PageDown: page, Home: -all, End: all }[event.key];
    if (dy !== undefined && scrolled(drawing, () => drawing.panBy(0, dy))) event.preventDefault();
  };

  element.addEventListener("pointerdown", down);
  element.addEventListener("pointermove", move);
  element.addEventListener("pointerup", up);
  element.addEventListener("pointercancel", up);
  drawing.addEventListener("zoom", sync);
  keys?.addEventListener("keydown", onKey);
  const observer = new ResizeObserver(sync);
  observer.observe(canvas);
  stage.append(element);
  sync();

  return {
    element,
    destroy() {
      observer.disconnect();
      keys?.removeEventListener("keydown", onKey);
      drawing.removeEventListener("zoom", sync);
      element.remove();
    },
  };
}
