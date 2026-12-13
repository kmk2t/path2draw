/**
 * What the bitmap of a canvas should measure: the box the browser really shows, in device pixels
 * (`devicePixelContentBoxSize`; Safari does not have it, so the fractional CSS size times the ratio there),
 * scaled down when `maxPixelRatio` is below the device pixel ratio.
 */
export async function expectedBitmap(
  canvas: HTMLCanvasElement,
  maxPixelRatio = 3,
): Promise<readonly [width: number, height: number]> {
  const entry = await observedOnce(canvas);
  const dpr = window.devicePixelRatio || 1;
  const device = entry.devicePixelContentBoxSize?.[0];
  if (device) {
    const scale = Math.min(dpr, maxPixelRatio) / dpr;
    return [
      Math.max(1, Math.round(device.inlineSize * scale)),
      Math.max(1, Math.round(device.blockSize * scale)),
    ];
  }
  const css = entry.contentBoxSize[0];
  if (!css) throw new Error("the browser reports no size for the canvas");
  const ratio = Math.min(dpr, maxPixelRatio);
  return [
    Math.max(1, Math.round(css.inlineSize * ratio)),
    Math.max(1, Math.round(css.blockSize * ratio)),
  ];
}

export const bitmapOf = (canvas: HTMLCanvasElement): readonly [number, number] => [
  canvas.width,
  canvas.height,
];

function observedOnce(canvas: HTMLCanvasElement): Promise<ResizeObserverEntry> {
  return new Promise((resolve) => {
    const observer = new ResizeObserver((entries) => {
      observer.disconnect();
      resolve(entries[0] as ResizeObserverEntry);
    });
    try {
      observer.observe(canvas, { box: "device-pixel-content-box" });
    } catch {
      observer.observe(canvas);
    }
  });
}
