import { applyToPoint, IDENTITY, multiply } from "../core/matrix.ts";
import { lineHeightOf, textLines } from "../core/text.ts";
import { textSize } from "./text-box.ts";
import { type FollowCaret, followCaretsWith } from "./text-field.ts";

const shiftInto = (from: number, to: number, lo: number, hi: number): number => {
  const nothingOfTheCanvasIsSeen = hi <= lo;
  return nothingOfTheCanvasIsSeen ? 0 : Math.round(Math.max(lo - from, Math.min(0, hi - to)));
};

// The keyboard of a phone may cover the page without resizing it: only visualViewport gets smaller
const shiftCanvasToCaret: FollowCaret = (env, options, field, placeField) => {
  const canvas = env.canvas as HTMLCanvasElement;
  const MARGIN_PX = 8;
  const { translate, clipPath } = canvas.style;
  // A browser scrolls these to a caret beyond their edge, and the user cannot scroll them back
  const scrolledOnlyByTheBrowser: [Element, "scrollLeft" | "scrollTop", number][] = [];
  for (let e = canvas.parentElement; e && e !== document.body; e = e.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(e);
    if (overflowX === "hidden") scrolledOnlyByTheBrowser.push([e, "scrollLeft", e.scrollLeft]);
    if (overflowY === "hidden") scrolledOnlyByTheBrowser.push([e, "scrollTop", e.scrollTop]);
  }
  const scrollBack = (): void => {
    for (const [element, side, start] of scrolledOnlyByTheBrowser) {
      if (element[side] !== start) element[side] = start;
    }
  };
  let x = 0;
  let y = 0;
  let canvasSize = "";

  const caretBox = () => {
    const { text, at } = options;
    const { value, selectionStart, selectionEnd, selectionDirection } = field;
    const caret = selectionDirection === "backward" ? selectionStart : selectionEnd;
    const lines = textLines(value.slice(0, caret));
    const { width } = textSize({ ...text, value: lines.at(-1) ?? "" });
    const lineHeight = lineHeightOf(text.size);
    const matrix = multiply(env.toClient?.() ?? IDENTITY, at);
    const [x1, y1] = applyToPoint(matrix, width, (lines.length - 1) * lineHeight);
    const [x2, y2] = applyToPoint(matrix, width, lines.length * lineHeight);
    return {
      left: Math.min(x1, x2),
      top: Math.min(y1, y2),
      right: Math.max(x1, x2),
      bottom: Math.max(y1, y2),
    };
  };

  const shiftCanvas = (): void => {
    scrollBack();
    const box = canvas.getBoundingClientRect();
    const caret = caretBox();
    const seenLeft = seen?.offsetLeft ?? 0;
    const seenTop = seen?.offsetTop ?? 0;
    const seenRight = seenLeft + (seen?.width ?? innerWidth);
    const seenBottom = seenTop + (seen?.height ?? innerHeight);
    const nextX = shiftInto(
      caret.left - x,
      caret.right - x,
      Math.max(box.left - x, seenLeft) + MARGIN_PX,
      Math.min(box.right - x, seenRight) - MARGIN_PX,
    );
    const nextY = shiftInto(
      caret.top - y,
      caret.bottom - y,
      Math.max(box.top - y, seenTop) + MARGIN_PX,
      Math.min(box.bottom - y, seenBottom) - MARGIN_PX,
    );
    if (nextX === x && nextY === y) return;
    x = nextX;
    y = nextY;
    const atRest = x === 0 && y === 0;
    canvas.style.translate = atRest ? translate : `${x}px ${y}px`;
    const insetToItsOldPlace = [-y, x, y, -x].map((px) => `${Math.max(0, px)}px`).join(" ");
    canvas.style.clipPath = atRest ? clipPath : `inset(${insetToItsOldPlace})`;
  };

  const show = (): void => {
    shiftCanvas();
    placeField();
  };
  const seen = window.visualViewport;
  field.addEventListener("input", show);
  document.addEventListener("selectionchange", show);
  seen?.addEventListener("resize", show);
  seen?.addEventListener("scroll", show);

  const end = (): void => {
    document.removeEventListener("selectionchange", show);
    seen?.removeEventListener("resize", show);
    seen?.removeEventListener("scroll", show);
    canvas.style.translate = translate;
    canvas.style.clipPath = clipPath;
    scrollBack();
  };

  const place = (): void => {
    if (!field.isConnected) {
      end();
      return;
    }
    const before = canvasSize;
    canvasSize = `${canvas.clientWidth} ${canvas.clientHeight}`;
    const shifted = x !== 0 || y !== 0;
    const onlyScrolledByTheUser = canvasSize === before && !shifted;
    if (!onlyScrolledByTheUser) show();
    else placeField();
  };
  return { place, show };
};

export const keepCaretsInSight = (): void => followCaretsWith(shiftCanvasToCaret);
