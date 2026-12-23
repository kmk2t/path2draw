import type { ShapeDraft } from "../index.ts";
import { parseColor, toCssColor, toHex } from "./color.ts";

const MOST_COLORS_SHOWN = 16;
const SAME_COLOR_AFTER_ANOTHER_TRACE = 8;
const MEASURED_PX_ALONG = 128;

export type ChangedColors = ReadonlyMap<string, string>;

type Paint = "fillStyle" | "strokeStyle";
const PAINTS = ["fillStyle", "strokeStyle"] as const satisfies readonly Paint[];

const hexOf = (css: string | undefined): string | undefined => {
  const color = css === undefined ? null : parseColor(css);
  return color && color.a > 0 ? toHex(color) : undefined;
};

const pathOf = ({ d }: ShapeDraft): Path2D => {
  if (typeof d === "string") return new Path2D(d);
  const path = new Path2D();
  d(path);
  return path;
};

function measureInk(
  ctx: CanvasRenderingContext2D,
  scale: number,
  uses: readonly (readonly [ShapeDraft, Paint])[],
): number {
  const { width, height } = ctx.canvas;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  for (const [draft, paint] of uses) {
    if (paint === "fillStyle") ctx.fill(pathOf(draft), draft.style?.fillRule ?? "nonzero");
    else {
      ctx.lineWidth = draft.style?.lineWidth ?? 1;
      ctx.stroke(pathOf(draft));
    }
  }
  const { data } = ctx.getImageData(0, 0, width, height);
  let ink = 0;
  for (let alpha = 3; alpha < data.length; alpha += 4) ink += data[alpha] as number;
  return ink;
}

/** The colors of the shapes as `#rrggbb`, the one that covers most first; none when there are too many to show. */
export function findColors(
  drafts: readonly ShapeDraft[],
  size: { readonly width: number; readonly height: number },
): string[] {
  const painted = new Map<string, (readonly [ShapeDraft, Paint])[]>();
  for (const draft of drafts) {
    if (draft.image) continue;
    for (const paint of PAINTS) {
      const hex = hexOf(draft.style?.[paint]);
      if (hex) painted.set(hex, [...(painted.get(hex) ?? []), [draft, paint]]);
    }
  }
  const hexes = [...painted.keys()];
  if (hexes.length > MOST_COLORS_SHOWN) return [];
  if (hexes.length < 2) return hexes;

  const scale = MEASURED_PX_ALONG / Math.max(size.width, size.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(size.width * scale);
  canvas.height = Math.ceil(size.height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return hexes;
  return [...painted]
    .map(([hex, uses]) => ({ hex, ink: measureInk(ctx, scale, uses) }))
    .sort((a, b) => b.ink - a.ink)
    .map(({ hex }) => hex);
}

export function recolor(
  drafts: readonly ShapeDraft[],
  changed: ChangedColors,
): readonly ShapeDraft[] {
  if (changed.size === 0) return drafts;
  const recolored = new Map<string, string>();
  const colorFor = (css: string): string => {
    const known = recolored.get(css);
    if (known !== undefined) return known;
    const [from, to] = [parseColor(css), parseColor(changed.get(hexOf(css) ?? "") ?? "")];
    const color = from && to ? toCssColor({ ...to, a: from.a }) : css;
    recolored.set(css, color);
    return color;
  };
  return drafts.map((draft) => {
    if (draft.image || !draft.style) return draft;
    const style = { ...draft.style };
    for (const paint of PAINTS) {
      const css = style[paint];
      if (css !== undefined) style[paint] = colorFor(css);
    }
    return { ...draft, style };
  });
}

const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

const farthestChannel = (a: string, b: string): number => {
  const other = channels(b);
  return Math.max(...channels(a).map((value, i) => Math.abs(value - (other[i] as number))));
};

/** The changed colors for the result of another trace, where the same color can be a little different. */
export function carryOver(changed: ChangedColors, found: readonly string[]): Map<string, string> {
  const carried = new Map<string, string>();
  for (const [from, to] of changed) {
    const [nearest] = found
      .map((hex) => ({ hex, distance: farthestChannel(from, hex) }))
      .filter(({ distance }) => distance <= SAME_COLOR_AFTER_ANOTHER_TRACE)
      .sort((a, b) => a.distance - b.distance);
    if (nearest) carried.set(nearest.hex, to);
  }
  return carried;
}
