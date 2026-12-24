import type { Edges } from "./clear-room.ts";

const AROUND_THE_FRAME_CSS_PX = 12;

const back = (from: number, to: number, start: number, end: number, covered: number): number => {
  const hidden = to + AROUND_THE_FRAME_CSS_PX - end;
  const beforeTheStartLeaves = from - AROUND_THE_FRAME_CSS_PX - start;
  return Math.round(Math.max(0, Math.min(hidden, beforeTheStartLeaves, covered)));
};

export function shiftBesideSheet(
  shapes: Edges,
  room: Edges,
  canvas: { readonly width: number; readonly height: number },
  sheet: { readonly side: "bottom" | "right"; readonly edge: number },
): { readonly x: number; readonly y: number } {
  const { side, edge } = sheet;
  return side === "right"
    ? { x: -back(shapes.left, shapes.right, room.left, edge, canvas.width - edge) || 0, y: 0 }
    : { x: 0, y: -back(shapes.top, shapes.bottom, room.top, edge, canvas.height - edge) || 0 };
}

export interface CanvasShift {
  to(shift: { readonly x: number; readonly y: number } | undefined): void;
}

export function canvasShift({ style }: HTMLCanvasElement): CanvasShift {
  let before: { readonly translate: string; readonly clipPath: string } | undefined;
  return {
    to(shift) {
      if (!shift || (shift.x === 0 && shift.y === 0)) {
        if (before) Object.assign(style, before);
        before = undefined;
        return;
      }
      before ??= { translate: style.translate, clipPath: style.clipPath };
      const { x, y } = shift;
      style.translate = `${x}px ${y}px`;
      style.clipPath = `inset(${-y}px 0px 0px ${-x}px)`;
    },
  };
}
