/** The sizes a `ResizeObserverEntry` of the canvas carries that decide its bitmap. */
export interface ObservedSizes {
  readonly devicePixelContentBoxSize?: ArrayLike<ResizeObserverSize> | undefined;
  readonly contentBoxSize?: ArrayLike<ResizeObserverSize> | undefined;
}

export interface BitmapSizeInput {
  /** The size the observer reported for the canvas, or none before its first report */
  observed: ObservedSizes | undefined;
  /** The content box in whole CSS pixels, from `clientWidth` and `clientHeight` */
  shown: { width: number; height: number };
  /** `window.devicePixelRatio` */
  pixelRatio: number;
  maxPixelRatio: number;
  /** The inline axis of the canvas is vertical, so its inline size is the height */
  vertical: boolean;
}

/**
 * How many pixels the bitmap of the canvas has.
 *
 * - Where the browser reports the box in device pixels (`devicePixelContentBoxSize`), that is the
 *   number: it is the box the browser really paints, snapped to its pixels. When `maxPixelRatio` is
 *   below the device pixel ratio, it is shrunk by the ratio of the two.
 * - Otherwise the content box in CSS pixels with its fraction (`contentBoxSize`, which a CSS
 *   transform does not change) times the ratio, rounded.
 * - Before the observer has reported, or where it reports neither: the whole CSS pixels times the ratio.
 */
export function bitmapSize({
  observed,
  shown,
  pixelRatio,
  maxPixelRatio,
  vertical,
}: BitmapSizeInput): { width: number; height: number } {
  const used = Math.min(pixelRatio, maxPixelRatio);
  const device = observed?.devicePixelContentBoxSize?.[0];
  const css = observed?.contentBoxSize?.[0];
  let width: number;
  let height: number;
  if (device && sound(device)) {
    const scale = used / pixelRatio;
    width = (vertical ? device.blockSize : device.inlineSize) * scale;
    height = (vertical ? device.inlineSize : device.blockSize) * scale;
  } else if (css && sound(css)) {
    width = (vertical ? css.blockSize : css.inlineSize) * used;
    height = (vertical ? css.inlineSize : css.blockSize) * used;
  } else {
    width = shown.width * used;
    height = shown.height * used;
  }
  return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
}

const sound = ({ inlineSize, blockSize }: ResizeObserverSize): boolean =>
  Number.isFinite(inlineSize) && Number.isFinite(blockSize) && inlineSize > 0 && blockSize > 0;
