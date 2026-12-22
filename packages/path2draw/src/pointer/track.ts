export interface PointerSample {
  /** Logical coordinates (Scene coordinates) */
  x: number;
  y: number;
  /** Pen only. null for mouse and finger */
  pressure: number | null;
  pointerType: string;
  event: PointerEvent;
}

export function movesAfter(press: PointerSample, unitsPerCssPx: number): number {
  const AFTER_CSS_PX = 4;
  const OF_A_FINGER_AFTER_CSS_PX = 8;
  return (press.pointerType === "touch" ? OF_A_FINGER_AFTER_CSS_PX : AFTER_CSS_PX) * unitsPerCssPx;
}

export function isSecondPress(
  before: PointerSample | undefined,
  press: PointerSample,
  unitsPerCssPx: number,
): boolean {
  const WITHIN_MS = 350;
  const WITHIN_CSS_PX = 12;
  const OF_A_FINGER_WITHIN_CSS_PX = 24;
  return (
    !!before &&
    press.event.timeStamp - before.event.timeStamp <= WITHIN_MS &&
    Math.hypot(press.x - before.x, press.y - before.y) <=
      (press.pointerType === "touch" ? OF_A_FINGER_WITHIN_CSS_PX : WITHIN_CSS_PX) * unitsPerCssPx
  );
}

export interface Drag {
  move?(samples: readonly PointerSample[]): void;
  end?(sample: PointerSample): void;
  cancel?(): void;
}

/**
 * The part of the drawing an element shows: `zoom` times larger, from the drawing point (`x`, `y`)
 * at its top left. With `baseWidth`, zoom 1 shows that many drawing units across the element,
 * at the same scale down. Otherwise, zoom 1 shows the whole drawing.
 */
export interface View {
  zoom: number;
  x: number;
  y: number;
  baseWidth?: number;
}

export interface TrackPointerOptions {
  /** Size in logical coordinates */
  size(): { width: number; height: number };
  /** The zoomed part of the drawing the element shows. Default: the whole drawing */
  view?(): View;
  /** Returning a Drag tracks it until release. null means do not track */
  start(sample: PointerSample): Drag | null;
  /** On every move (also while tracking). null if the pointer moves outside while not tracking */
  hover?(sample: PointerSample | null): void;
}

export interface PointerTracker {
  /** Cancels the operation being tracked (calls Drag.cancel) */
  cancel(): void;
  readonly active: boolean;
  destroy(): void;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const inside = (el: HTMLElement, outer: Box, border: boolean): Box => {
  const style = getComputedStyle(el);
  const length = (name: string): number => Number.parseFloat(style.getPropertyValue(name));
  const [left, top, right, bottom] = ["left", "top", "right", "bottom"].map(
    (side) => length(`padding-${side}`) + (border ? length(`border-${side}-width`) : 0),
  ) as [number, number, number, number];
  return {
    left: outer.left + left,
    top: outer.top + top,
    width: outer.width - left - right,
    height: outer.height - top - bottom,
  };
};

export const contentBox = (el: HTMLElement): Box => inside(el, el.getBoundingClientRect(), true);

export const contentSize = (el: HTMLElement): Box =>
  inside(el, { left: 0, top: 0, width: el.clientWidth, height: el.clientHeight }, false);

export function toScenePoint(
  rect: Box,
  size: { width: number; height: number },
  clientX: number,
  clientY: number,
  { zoom, x, y, baseWidth }: View = { zoom: 1, x: 0, y: 0 },
): { x: number; y: number } {
  const [units, pixels] =
    baseWidth === undefined ? [size.height, rect.height] : [baseWidth, rect.width];
  return {
    x: x + ((clientX - rect.left) * (baseWidth ?? size.width)) / (rect.width * zoom),
    y: y + ((clientY - rect.top) * units) / (pixels * zoom),
  };
}

export function trackPointer(el: HTMLElement, options: TrackPointerOptions): PointerTracker {
  let current: { id: number; rect: Box; drag: Drag } | null = null;
  let starting = false;
  let destroyed = false;

  const sampleOf = (e: PointerEvent, rect: Box): PointerSample => {
    return {
      ...toScenePoint(rect, options.size(), e.clientX, e.clientY, options.view?.()),
      pressure: e.pointerType === "pen" ? e.pressure : null,
      pointerType: e.pointerType,
      event: e,
    };
  };

  const release = (id: number): void => {
    try {
      if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
    } catch {
      // Already released
    }
  };

  const down = (e: PointerEvent): void => {
    if (current || starting || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) {
      return;
    }
    const rect = contentBox(el);
    let drag: Drag | null;
    starting = true;
    try {
      drag = options.start(sampleOf(e, rect));
    } finally {
      starting = false;
    }
    if (!drag) return;
    e.preventDefault();
    current = { id: e.pointerId, rect, drag };
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // When it cannot be captured, such as a synthetic event
    }
  };

  const moved = (e: PointerEvent): void => {
    const c = current;
    options.hover?.(sampleOf(e, c?.rect ?? contentBox(el)));
    if (!c || e.pointerId !== c.id) return;
    // High-frequency input piles up multiple events per frame, so read them all at once
    const events = e.getCoalescedEvents?.() ?? [];
    c.drag.move?.((events.length > 0 ? events : [e]).map((ev) => sampleOf(ev, c.rect)));
  };

  const up = (e: PointerEvent): void => {
    const c = current;
    if (!c || e.pointerId !== c.id) return;
    current = null;
    release(c.id);
    c.drag.end?.(sampleOf(e, c.rect));
  };

  const cancelled = (e: PointerEvent): void => {
    if (current && e.pointerId === current.id) cancel();
  };

  const leave = (): void => {
    if (!current) options.hover?.(null);
  };

  const prevent = (e: Event): void => e.preventDefault();

  function cancel(): void {
    const c = current;
    if (!c) return;
    current = null;
    release(c.id);
    c.drag.cancel?.();
  }

  el.addEventListener("pointerdown", down);
  el.addEventListener("pointermove", moved);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", cancelled);
  el.addEventListener("pointerleave", leave);
  // So that the gesture is not interrupted by the long-press menu of touch and pen
  el.addEventListener("contextmenu", prevent);

  return {
    cancel,
    get active() {
      return current !== null || starting;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (current) release(current.id);
      current = null;
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", moved);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancelled);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("contextmenu", prevent);
    },
  };
}
