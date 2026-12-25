import type { Drawing } from "../index.ts";

const PAN = 50;
const PAN_FAR = 200;

const A_ROUNDING_ERROR_NOT_A_SCROLL_CSS_PX = 0.01;
export const PAGE_KEYS_SCROLL_THIS_SHARE_OF_THE_VIEW = 0.9;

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

/**
 * What the arrow keys and, on an infinite canvas, Page Up, Page Down and Home do to the view.
 * False when nothing moved and the drawing is not zoomed in, so that the key scrolls the page.
 */
export function scrollByKey(
  drawing: Drawing,
  canvas: HTMLCanvasElement,
  viewHeight: number,
  key: string,
  arrow: readonly [number, number] | undefined,
  far: boolean,
): boolean {
  if (!arrow) {
    pageKeyOnAnInfiniteCanvas(drawing, viewHeight, key);
    return true;
  }
  const step = far ? PAN_FAR : PAN;
  return scrollOnPaper(drawing, canvas, arrow[0] * step, arrow[1] * step) || drawing.view.zoom > 1;
}
