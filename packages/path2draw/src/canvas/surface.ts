export type Surface =
  | { kind: "offscreen"; canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D }
  | { kind: "dom"; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };

export function createSurface(width: number, height: number): Surface {
  if (typeof OffscreenCanvas === "function") {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (ctx) return { kind: "offscreen", canvas, ctx };
  }
  if (typeof document === "object" && typeof document.createElement === "function") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx) return { kind: "dom", canvas, ctx };
  }
  throw new Error("path2draw needs OffscreenCanvas or a DOM canvas");
}
