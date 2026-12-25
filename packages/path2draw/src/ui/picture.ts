import type { Drawing } from "../index.ts";

/**
 * What is under the lines with a `backgroundImage`, both on the screen and in the PNG: white, then
 * the picture as large as the drawing. It covers the `background` of the drawing.
 */
export function paintPicture(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  picture: CanvasImageSource,
  width: number,
  height: number,
): void {
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(picture, 0, 0, width, height);
}

export function drawingPng(drawing: Drawing, picture?: CanvasImageSource): Promise<Blob> {
  if (!picture) return drawing.toBlob({ scale: 2 });
  return drawing.toBlob({
    beforeDraw: (ctx) => paintPicture(ctx, picture, drawing.width, drawing.height),
  });
}
