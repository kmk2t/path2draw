/** Where the view may be on one axis, in drawing units: the place it starts at and the ends it stops at. */
export interface ViewRange {
  home: number;
  lo: number;
  hi: number;
}

/**
 * The range of the view's start on one axis. `shown` is the length the view shows and `size` the
 * length of the drawing, both in drawing units.
 *
 * Without `panMargin`, the view stays inside the drawing, and a drawing shorter than the view sits
 * at the start. With it, the view may pass each end of the drawing by `panMargin` times the
 * shorter of the two lengths, and a drawing shorter than the view starts in the middle.
 */
export function viewRange(shown: number, size: number, panMargin?: number): ViewRange {
  const slack = size - shown;
  if (panMargin === undefined) return { home: 0, lo: 0, hi: Math.max(0, slack) };
  const margin = panMargin * Math.min(shown, size);
  if (slack < 0) return { home: slack / 2, lo: slack / 2 - margin, hi: slack / 2 + margin };
  return { home: 0, lo: 0 - margin, hi: slack + margin };
}

/**
 * Where a scroll that stays on the drawing (the wheel) puts the view: inside the range without a
 * margin. A view that is in the margin already may stay there, and moves only towards the drawing.
 */
export function scrollOnDrawing(
  to: number,
  from: number,
  shown: number,
  size: number,
  panMargin?: number,
): number {
  const { lo, hi } = viewRange(shown, size, panMargin === undefined ? undefined : 0);
  return Math.max(Math.min(from, lo), Math.min(Math.max(from, hi), to));
}
