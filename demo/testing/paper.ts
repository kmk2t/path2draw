import type { Drawing } from "path2draw";

type Mapping = Pick<Drawing, "pointOf" | "width" | "height">;

const drawings = new WeakMap<HTMLCanvasElement, Mapping>();

/**
 * The box of `.p2d-app-paper` is rounded to the layout unit of the browser (1/64 px; 1/60 px in
 * Firefox), so a pointer placed from it lands a little beside the point that the drawing maps it to
 * when the paper does not sit on whole pixels.
 */
export function measurePaperWith(canvas: HTMLCanvasElement, drawing: Mapping): void {
  drawings.set(canvas, drawing);
}

export function paperBox(canvas: HTMLCanvasElement): DOMRect {
  const drawing = drawings.get(canvas);
  const box = canvas.getBoundingClientRect();
  if (drawing && box.width > 0 && box.height > 0) return paperFromTheDrawing(box, drawing);
  const paper = canvas.parentElement?.querySelector<HTMLElement>(":scope > .p2d-app-paper");
  if (!paper?.style.width) return box;
  return paper.getBoundingClientRect();
}

function paperFromTheDrawing(box: DOMRect, drawing: Mapping): DOMRect {
  if (!Number.isFinite(drawing.width)) return box;
  const from = drawing.pointOf({ clientX: box.left, clientY: box.top });
  const to = drawing.pointOf({ clientX: box.right, clientY: box.bottom });
  const across = box.width / (to.x - from.x);
  const down = box.height / (to.y - from.y);
  return new DOMRect(
    box.left - from.x * across,
    box.top - from.y * down,
    drawing.width * across,
    drawing.height * down,
  );
}

export function paperInBitmap(canvas: HTMLCanvasElement) {
  const box = canvas.getBoundingClientRect();
  const paper = paperBox(canvas);
  const scale = box.width > 0 ? canvas.width / box.width : 1;
  return {
    left: (paper.left - box.left) * scale,
    top: (paper.top - box.top) * scale,
    width: paper.width * scale,
    height: paper.height * scale,
  };
}
