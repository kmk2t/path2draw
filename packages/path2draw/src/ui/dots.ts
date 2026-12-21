const DOTS_ARE_THIS_FAR_APART_CSS_PX = 24;
const DOT_RADIUS_CSS_PX = 1;
const FAINT_GRAY = "rgb(128 128 128 / 0.5)";

export function nudgeStep(unitsPerPixel: number): number {
  if (!(unitsPerPixel > 0 && Number.isFinite(unitsPerPixel))) return 1;
  return 2 ** Math.round(Math.log2(unitsPerPixel));
}

export function dotSpacing(zoom: number): number {
  return DOTS_ARE_THIS_FAR_APART_CSS_PX * nudgeStep(1 / zoom);
}

export function paintDots(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  bitmapWidth: number,
  bitmapHeight: number,
  zoom: number,
): void {
  const { a: scaleX, d: scaleY, e, f } = ctx.getTransform();
  if (!(scaleX > 0 && scaleY > 0 && zoom > 0)) return;
  const radius = DOT_RADIUS_CSS_PX / zoom;
  const spacing = dotSpacing(zoom);
  const left = (0 - e) / scaleX - radius;
  const top = (0 - f) / scaleY - radius;
  const right = (bitmapWidth - e) / scaleX + radius;
  const bottom = (bitmapHeight - f) / scaleY + radius;
  ctx.fillStyle = FAINT_GRAY;
  ctx.beginPath();
  for (let x = Math.ceil(left / spacing) + 0; x * spacing <= right; x++) {
    for (let y = Math.ceil(top / spacing) + 0; y * spacing <= bottom; y++) {
      ctx.moveTo(x * spacing + radius, y * spacing);
      ctx.arc(x * spacing, y * spacing, radius, 0, 2 * Math.PI);
    }
  }
  ctx.fill();
}
