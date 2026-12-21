import type { ShapeText } from "../core/index.ts";
import { lineHeightOf, textLines } from "../core/text.ts";

let measuring: CanvasRenderingContext2D | null = null;

/** The size of a text in its own units, measured with a canvas, rounded up to 2 decimals */
export function textSize({ value, size, family }: ShapeText): { width: number; height: number } {
  const ROUNDING_SLACK = 1e-6;
  measuring ??= document.createElement("canvas").getContext("2d");
  const lines = textLines(value);
  let width = 0;
  if (measuring) {
    measuring.font = `${size}px ${family}`;
    for (const line of lines) width = Math.max(width, measuring.measureText(line).width);
  }
  const up = (n: number): number => Math.ceil(n * 100 - ROUNDING_SLACK) / 100;
  return { width: up(width), height: up(lines.length * lineHeightOf(size)) };
}

/** The box of a text as the `d` of its shape */
export function textBox(text: ShapeText): string {
  const { width, height } = textSize(text);
  return `M0 0H${width}V${height}H0Z`;
}
