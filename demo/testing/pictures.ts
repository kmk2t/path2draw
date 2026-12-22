export function paintedCanvas(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  paint(canvas.getContext("2d") as CanvasRenderingContext2D);
  return canvas;
}

export const solid = (color: string, width = 40, height = 40): HTMLCanvasElement =>
  paintedCanvas(width, height, (ctx) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, width, height);
  });

export const solidSrc = (color: string, width = 40, height = 40): string =>
  solid(color, width, height).toDataURL("image/png");

export function encoded(canvas: HTMLCanvasElement, type?: string, quality?: number): Blob | null {
  const url = canvas.toDataURL(type, quality);
  const [, mime, base64] = /^data:([^;,]+);base64,(.+)$/.exec(url) ?? [];
  if (!mime || !base64) return null;
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  return new Blob([bytes], { type: mime });
}

export function fileOf(
  canvas: HTMLCanvasElement,
  type = "image/png",
  name = "picture",
): Promise<File> {
  const blob = encoded(canvas, type);
  if (!blob) return Promise.reject(new Error("the canvas gave no file"));
  return Promise.resolve(new File([blob], name, { type: blob.type }));
}

export async function withOrientation(jpeg: Blob, orientation: number): Promise<File> {
  const bytes = new Uint8Array(await jpeg.arrayBuffer());
  const exif = [
    0xff,
    0xe1,
    0x00,
    0x22,
    0x45,
    0x78,
    0x69,
    0x66,
    0x00,
    0x00,
    0x4d,
    0x4d,
    0x00,
    0x2a,
    0x00,
    0x00,
    0x00,
    0x08,
    0x00,
    0x01,
    0x01,
    0x12,
    0x00,
    0x03,
    0x00,
    0x00,
    0x00,
    0x01,
    0x00,
    orientation,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
  ];
  return new File([bytes.subarray(0, 2), new Uint8Array(exif), bytes.subarray(2)], "photo.jpg", {
    type: "image/jpeg",
  });
}

export async function decoded(src: string): Promise<{
  width: number;
  height: number;
  pixel(fx: number, fy: number): readonly [number, number, number, number];
}> {
  const element = new Image();
  element.src = src;
  await element.decode();
  const { naturalWidth: width, naturalHeight: height } = element;
  const canvas = paintedCanvas(width, height, (ctx) => ctx.drawImage(element, 0, 0));
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  return {
    width,
    height,
    pixel: (fx, fy) =>
      Array.from(
        ctx.getImageData(
          Math.min(width - 1, Math.floor(width * fx)),
          Math.min(height - 1, Math.floor(height * fy)),
          1,
          1,
        ).data,
      ) as unknown as [number, number, number, number],
  };
}
