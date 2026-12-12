// What the move tool paints around the selected shape (the dashed frame, the corner handles), seen from
// the pixels of the canvas of a drawing of path2draw.
import type { Board, Xy } from "./eraser-board.ts";

export const bluish = ([r, , b]: readonly number[]) => (b as number) - (r as number) > 60;
export const reddish = ([r, , b]: readonly number[]) => (r as number) - (b as number) > 60;

/** The frame is this many CSS pixels outside the outline of the shape. */
export const FRAME_GAP_CSS_PX = 4;

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The box of a shape with the width of its line: where its outline ends. */
export const outlineOf = (box: Box, lineWidth: number): Box => ({
  left: box.left - lineWidth / 2,
  top: box.top - lineWidth / 2,
  right: box.right + lineWidth / 2,
  bottom: box.bottom + lineWidth / 2,
});

/** Where the frame of the selected shape is: the outline and the gap of 4 CSS pixels. */
export const frameOf = (b: Board, box: Box, lineWidth: number): Box => {
  const gap = FRAME_GAP_CSS_PX * b.unitsPerPixel;
  const outline = outlineOf(box, lineWidth);
  return {
    left: outline.left - gap,
    top: outline.top - gap,
    right: outline.right + gap,
    bottom: outline.bottom + gap,
  };
};

export const movedBy = (box: Box, dx: number, dy: number): Box => ({
  left: box.left + dx,
  right: box.right + dx,
  top: box.top + dy,
  bottom: box.bottom + dy,
});

/**
 * Whether the canvas shows a dashed line of the color along the four sides of `box` (units): `true` if it is on
 * every side, `false` if on none, and an error if on some sides only.
 */
export function dashedFrameAround(b: Board, box: Box, color = bluish): boolean {
  const image = b.image();
  const anyPixelAround = ([x, y]: Xy, sideways = 1): boolean => {
    const left = Math.round(x / b.unitsPerPixel) - sideways;
    const top = Math.round(y / b.unitsPerPixel) - 1;
    for (let py = top; py < top + 3; py++) {
      for (let px = left; px <= left + 2 * sideways; px++) {
        const i = (py * image.width + px) * 4;
        if (
          color([image.data[i] as number, image.data[i + 1] as number, image.data[i + 2] as number])
        ) {
          return true;
        }
      }
    }
    return false;
  };
  const shareOfLineInColor = (from: Xy, to: Xy): number => {
    const samples = 80;
    let inColor = 0;
    for (let i = 0; i <= samples; i++) {
      const at: Xy = [
        from[0] + ((to[0] - from[0]) * i) / samples,
        from[1] + ((to[1] - from[1]) * i) / samples,
      ];
      if (anyPixelAround(at)) inColor += 1;
    }
    return inColor / (samples + 1);
  };
  const { left, top, right, bottom } = box;
  const inset = 12 * b.unitsPerPixel;
  const sides: [Xy, Xy][] = [
    [
      [left + inset, top],
      [right - inset, top],
    ],
    [
      [left + inset, bottom],
      [right - inset, bottom],
    ],
    [
      [left, top + inset],
      [left, bottom - inset],
    ],
    [
      [right, top + inset],
      [right, bottom - inset],
    ],
  ];
  const shares = sides.map(([from, to]) => shareOfLineInColor(from, to));
  const dashedOnEverySide = shares.every((share) => share > 0.3 && share < 0.97);
  const onNoSide = shares.every((share) => share === 0);
  if (!dashedOnEverySide && !onNoSide) throw new Error(`a frame on some sides only: ${shares}`);
  return dashedOnEverySide;
}

export interface Overlay {
  /** The line widths of the frames drawn with strokeRect, in CSS pixels. */
  frames: number[];
  /** The size and the line width of the handles drawn with rect, in CSS pixels. */
  handles: { size: number; lineWidth: number }[];
}

/**
 * Records what the next paints of the canvas draw with `strokeRect` (the frame) and `rect` (a handle): the context
 * of the canvas is the one the drawing paints with.
 */
export function recordOverlay(b: Board): Overlay {
  const ctx = b.canvas.getContext("2d") as CanvasRenderingContext2D;
  const cssPx = (units: number) => units * ctx.getTransform().a;
  const overlay: Overlay = { frames: [], handles: [] };
  const { strokeRect, rect } = ctx;
  ctx.strokeRect = function (...args) {
    overlay.frames.push(cssPx(this.lineWidth));
    return strokeRect.apply(this, args);
  };
  ctx.rect = function (...args) {
    overlay.handles.push({ size: cssPx(args[2]), lineWidth: cssPx(this.lineWidth) });
    return rect.apply(this, args);
  };
  return overlay;
}
