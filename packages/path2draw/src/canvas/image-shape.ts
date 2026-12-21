import { isImageSrc } from "../core/image.ts";
import { boxInArea, pixelsWithin } from "../core/image-box.ts";
import type { Matrix } from "../core/matrix.ts";
import { placingArea } from "../core/placing-area.ts";
import type { ShapeImage } from "../core/types.ts";

const MAX_SIDE = 2048;
const JPEG_QUALITY = 0.92;
const SVG = "image/svg+xml";

export interface ImageShapeDraft {
  readonly d: string;
  readonly style: Record<string, never>;
  readonly image: ShapeImage;
  readonly transform?: Matrix;
}

interface Loaded {
  readonly image: CanvasImageSource;
  readonly width: number;
  readonly height: number;
  readonly vector: boolean;
  release(): void;
}

const fail = (reason: string): Error => new Error(`imageShape: ${reason}`);
const undecodable = (): Error =>
  fail("the file is not an image the browser can decode, or it cannot be decoded");

const positive = (n: unknown): n is number => typeof n === "number" && n > 0;

function sizeOf(source: object): [number, number] {
  const s = source as Record<string, unknown>;
  for (const [w, h] of [
    ["naturalWidth", "naturalHeight"],
    ["videoWidth", "videoHeight"],
    ["displayWidth", "displayHeight"],
    ["width", "height"],
  ] as const) {
    if (positive(s[w]) && positive(s[h])) return [s[w], s[h]];
  }
  return [0, 0];
}

async function viaImageElement(blob: Blob, vector: boolean): Promise<Loaded> {
  const url = URL.createObjectURL(blob);
  const release = () => URL.revokeObjectURL(url);
  const element = new Image();
  element.src = url;
  try {
    await element.decode();
  } catch {
    release();
    throw undecodable();
  }
  const [width, height] = sizeOf(element);
  if (!width) {
    release();
    throw fail("the image has no size of its own");
  }
  return { image: element, width, height, vector, release };
}

async function load(source: unknown): Promise<Loaded> {
  if (typeof Blob !== "undefined" && source instanceof Blob) {
    const vector = source.type === SVG;
    if (vector || typeof createImageBitmap !== "function") return viaImageElement(source, vector);
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(source);
    } catch {
      const svg = /<svg[\s>]/i.test(await source.slice(0, 2048).text());
      try {
        return await viaImageElement(svg ? new Blob([source], { type: SVG }) : source, svg);
      } catch {
        throw undecodable();
      }
    }
    return {
      image: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      vector,
      release: () => bitmap.close(),
    };
  }
  if (typeof source !== "object" || source === null) {
    throw new TypeError("imageShape: pass a File, a Blob or an image that is loaded");
  }
  if (
    typeof HTMLImageElement !== "undefined" &&
    source instanceof HTMLImageElement &&
    !source.complete
  ) {
    try {
      await source.decode();
    } catch {
      throw undecodable();
    }
  }
  const [width, height] = sizeOf(source);
  if (!width) throw fail("the image has no size");
  return { image: source as CanvasImageSource, width, height, vector: false, release() {} };
}

type Surface = OffscreenCanvas | HTMLCanvasElement;

function surface(width: number, height: number): Surface {
  if (typeof OffscreenCanvas === "function") return new OffscreenCanvas(width, height);
  return Object.assign(document.createElement("canvas"), { width, height });
}

function encode(canvas: Surface, type: string, quality?: number): Promise<Blob> {
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type, quality });
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(fail("the picture cannot be encoded"))),
      type,
      quality,
    ),
  );
}

function hasTransparency(data: Uint8ClampedArray): boolean {
  for (let i = 3; i < data.length; i += 4) if ((data[i] as number) < 255) return true;
  return false;
}

async function dataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:${blob.type};base64,${btoa(binary)}`;
}

export async function imageShape(source: unknown, drawing: unknown): Promise<ImageShapeDraft> {
  if (
    typeof drawing !== "object" ||
    drawing === null ||
    typeof (drawing as { width?: unknown }).width !== "number" ||
    typeof (drawing as { height?: unknown }).height !== "number"
  ) {
    throw new TypeError("imageShape: the second argument must be a drawing");
  }
  const loaded = await load(source);
  try {
    const target = loaded.vector
      ? pixelsWithin(
          (loaded.width * MAX_SIDE) / Math.max(loaded.width, loaded.height),
          (loaded.height * MAX_SIDE) / Math.max(loaded.width, loaded.height),
          MAX_SIDE,
        )
      : pixelsWithin(loaded.width, loaded.height, MAX_SIDE);
    const canvas = surface(target.width, target.height);
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D | null;
    if (!ctx) throw fail("the browser has no 2d canvas to scale the picture on");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(loaded.image, 0, 0, target.width, target.height);
    const type = hasTransparency(ctx.getImageData(0, 0, target.width, target.height).data)
      ? "image/png"
      : "image/jpeg";
    const src = await dataUrl(
      await encode(canvas, type, type === "image/jpeg" ? JPEG_QUALITY : undefined),
    );
    if (!isImageSrc(src)) throw fail("the browser cannot make a PNG or JPEG of the picture");
    const box = boxInArea(
      placingArea(drawing as { width: number; height: number }),
      target.width,
      target.height,
    );
    return {
      d: `M0 0H${box.width}V${box.height}H0Z`,
      style: {},
      image: { src, width: box.width, height: box.height },
      ...(box.x || box.y ? { transform: [1, 0, 0, 1, box.x, box.y] as const } : {}),
    };
  } finally {
    loaded.release();
  }
}
