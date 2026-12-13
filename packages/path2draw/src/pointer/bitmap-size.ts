export interface ObservedSizes {
  readonly devicePixelContentBoxSize?: ArrayLike<ResizeObserverSize> | undefined;
  readonly contentBoxSize?: ArrayLike<ResizeObserverSize> | undefined;
}

export interface BitmapSizeInput {
  observed: ObservedSizes | undefined;
  clientSize: { width: number; height: number };
  pixelRatio: number;
  maxPixelRatio: number;
  inlineAxisIsVertical: boolean;
}

export function bitmapSize({
  observed,
  clientSize,
  pixelRatio,
  maxPixelRatio,
  inlineAxisIsVertical,
}: BitmapSizeInput): { width: number; height: number } {
  const used = Math.min(pixelRatio, maxPixelRatio);
  const device = observed?.devicePixelContentBoxSize?.[0];
  const css = observed?.contentBoxSize?.[0];
  let width: number;
  let height: number;
  if (device && sound(device)) {
    const scale = used / pixelRatio;
    width = (inlineAxisIsVertical ? device.blockSize : device.inlineSize) * scale;
    height = (inlineAxisIsVertical ? device.inlineSize : device.blockSize) * scale;
  } else if (css && sound(css)) {
    width = (inlineAxisIsVertical ? css.blockSize : css.inlineSize) * used;
    height = (inlineAxisIsVertical ? css.inlineSize : css.blockSize) * used;
  } else {
    width = clientSize.width * used;
    height = clientSize.height * used;
  }
  return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
}

const sound = ({ inlineSize, blockSize }: ResizeObserverSize): boolean =>
  Number.isFinite(inlineSize) && Number.isFinite(blockSize) && inlineSize > 0 && blockSize > 0;
