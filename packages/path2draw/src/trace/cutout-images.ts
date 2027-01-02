import type { ShapeDraft } from "../publicInterface.ts";
import type { Cutout } from "../wasm/trace-module.ts";
import { canvasOf } from "./pixels.ts";

const WEBP = "image/webp";
const WEBP_QUALITY = 0.9;
const MOST_PIXELS_ALONG_PNG = 1024;

function dataUrlOf(canvas: HTMLCanvasElement): string {
  const url = canvas.toDataURL(WEBP, WEBP_QUALITY);
  const scale = MOST_PIXELS_ALONG_PNG / Math.max(canvas.width, canvas.height);
  if (url.startsWith(`data:${WEBP}`) || scale >= 1) return url;
  const small = canvasOf(
    Math.max(1, Math.round(canvas.width * scale)),
    Math.max(1, Math.round(canvas.height * scale)),
  );
  small.ctx.imageSmoothingQuality = "high";
  small.ctx.drawImage(canvas, 0, 0, small.canvas.width, small.canvas.height);
  return small.canvas.toDataURL();
}

/** `scale`: how much larger the image was than the pixels */
export function imageOf({ left, top, width, height, data }: Cutout, scale: number): ShapeDraft {
  const { canvas, ctx } = canvasOf(width, height);
  const cut = ctx.createImageData(width, height);
  cut.data.set(data);
  ctx.putImageData(cut, 0, 0);
  const inImage = (pixels: number) => Math.round(pixels * scale * 100) / 100;
  const [boxWidth, boxHeight] = [inImage(width), inImage(height)];
  return {
    d: `M0 0H${boxWidth}V${boxHeight}H0Z`,
    image: { src: dataUrlOf(canvas), width: boxWidth, height: boxHeight },
    transform: [1, 0, 0, 1, inImage(left), inImage(top)],
  };
}
