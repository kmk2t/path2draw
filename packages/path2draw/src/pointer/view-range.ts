export interface ViewRange {
  home: number;
  lo: number;
  hi: number;
}

const clamp = (value: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, value));

export function viewRange(shown: number, size: number, panMargin?: number): ViewRange {
  const slack = size - shown;
  const viewStaysInsideTheDrawing = panMargin === undefined;
  if (viewStaysInsideTheDrawing) return { home: 0, lo: 0, hi: Math.max(0, slack) };
  const margin = panMargin * Math.min(shown, size);
  const drawingIsShorterThanTheView = slack < 0;
  if (drawingIsShorterThanTheView) {
    const middle = slack / 2;
    return { home: middle, lo: middle - margin, hi: middle + margin };
  }
  return { home: 0, lo: 0 - margin, hi: slack + margin };
}

export function scrollOnDrawing(
  to: number,
  from: number,
  shown: number,
  size: number,
  panMargin?: number,
): number {
  const withoutMargin = viewRange(shown, size, panMargin === undefined ? undefined : 0);
  const fromTheMarginOnlyTowardsTheDrawing = {
    lo: Math.min(from, withoutMargin.lo),
    hi: Math.max(from, withoutMargin.hi),
  };
  return clamp(to, fromTheMarginOnlyTowardsTheDrawing.lo, fromTheMarginOnlyTowardsTheDrawing.hi);
}
