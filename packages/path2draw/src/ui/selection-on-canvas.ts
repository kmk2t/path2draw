import type { Drawing, ShapeData } from "../index.ts";
import type { Place } from "./bar-place.ts";
import type { Edges } from "./clear-room.ts";
import { type Box, boxWithoutSharpCorners, rotateHandleAt } from "./drawn.ts";
import { unitsPerPixelOf } from "./units-per-pixel.ts";

export type SelectionOnCanvas = Edges & { readonly handle?: Place };

export function selectionOnCanvas(
  drawing: Drawing,
  canvas: HTMLCanvasElement,
): () => SelectionOnCanvas | undefined {
  let framed: { readonly shapes: readonly ShapeData[]; readonly box: Box | null } | undefined;
  return () => {
    const { shapes } = drawing.selection;
    if (framed?.shapes !== shapes) framed = { shapes, box: boxWithoutSharpCorners(shapes) };
    const { box } = framed;
    const unitsPerPixel = unitsPerPixelOf(drawing, canvas);
    if (!box || !(unitsPerPixel > 0)) return undefined;
    const view = canvas.getBoundingClientRect();
    const start = drawing.pointOf({ clientX: view.left, clientY: view.top });
    const left = (box.x - start.x) / unitsPerPixel;
    const top = (box.y - start.y) / unitsPerPixel;
    const handle = rotateHandleAt(shapes, box, unitsPerPixel);
    return {
      left,
      top,
      right: left + box.width / unitsPerPixel,
      bottom: top + box.height / unitsPerPixel,
      ...(handle && {
        handle: {
          left: (handle.x - start.x) / unitsPerPixel,
          top: (handle.y - start.y) / unitsPerPixel,
        },
      }),
    };
  };
}
