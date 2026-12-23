import { lineHeightOf } from "../core/text.ts";
import { movesAfter, type PointerSample } from "./track.ts";

export interface TextPlace {
  readonly x: number;
  readonly top: number;
  readonly size: number;
}

export interface TracedText extends TextPlace {
  readonly width: number;
}

const LOWEST_TRACED_LINE_CSS_PX = 12;
const DIGITS_OF_A_TRACED_SIZE = 4;

export const pressedText = ({ x, y }: { x: number; y: number }, size: number): TextPlace => ({
  x,
  top: y - lineHeightOf(size) / 2,
  size,
});

/**
 * The line of text that is as high as the drag, or `null` while the pointer has not moved further
 * than a press does. A drag that is too flat to read a text of its height is a line of `usualSize`
 * at the height of the press.
 */
export function tracedText(
  press: PointerSample,
  to: PointerSample,
  usualSize: number,
  unitsPerCssPx: number,
): TracedText | null {
  const width = Math.abs(to.x - press.x);
  const height = Math.abs(to.y - press.y);
  if (Math.hypot(width, height) < movesAfter(press, unitsPerCssPx)) return null;
  const x = Math.min(press.x, to.x);
  if (height < LOWEST_TRACED_LINE_CSS_PX * unitsPerCssPx) {
    return { ...pressedText({ x, y: press.y }, usualSize), width };
  }
  const size = Number((height / lineHeightOf(1)).toPrecision(DIGITS_OF_A_TRACED_SIZE));
  return { x, top: Math.min(press.y, to.y), size, width };
}
