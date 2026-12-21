import { drawnShape, fillTextLines, imageSource } from "../pointer/internals.ts";
import type { Drawing, ShapeData } from "../publicInterface.ts";
import { COLOR_LIMIT, colorOfId, type Peer } from "./peers.ts";

interface Ink {
  readonly color: string;
  readonly tag: string;
  readonly text: string;
}

const inks = new Map<string, Ink | null>();
let probe: CanvasRenderingContext2D | null | undefined;

const linear = (channel: number): number => {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

function inkOf(color: string): Ink | null {
  const known = inks.get(color);
  if (known !== undefined) return known;
  if (inks.size > 200) inks.clear();
  let ink: Ink | null = null;
  if (color.length <= COLOR_LIMIT) {
    probe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const context = probe;
    if (context) {
      // A value that is not a color leaves what was there: it shows when the start differs
      const read = (start: string) => {
        context.fillStyle = start;
        context.fillStyle = color;
        return context.fillStyle;
      };
      if (read("#010203") === read("#040506")) {
        context.clearRect(0, 0, 1, 1);
        context.fillRect(0, 0, 1, 1);
        const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
        if (a > 0) {
          const alpha = a / 255;
          const over = (channel: number) => channel * alpha + 255 * (1 - alpha);
          const light =
            0.2126 * linear(over(r)) + 0.7152 * linear(over(g)) + 0.0722 * linear(over(b));
          ink = {
            color,
            tag: a === 255 ? color : `rgb(${over(r)} ${over(g)} ${over(b)})`,
            text: light < 0.179 ? "#fff" : "#000",
          };
        }
      }
    }
  }
  inks.set(color, ink);
  return ink;
}

const inkOfPeer = (peer: Peer): Ink => {
  const own = peer.color === undefined ? null : inkOf(peer.color);
  if (own) return own;
  const color = colorOfId(peer.id);
  return inkOf(color) ?? { color, tag: color, text: "#fff" };
};

interface Outline {
  readonly path: Path2D;
  readonly bounds: { readonly x: number; readonly y: number } | null;
}
const outlines = new WeakMap<ShapeData, Outline>();

function outlineOf(data: ShapeData): Outline {
  let outline = outlines.get(data);
  if (!outline) {
    const geometry = drawnShape(data);
    outline = { path: new Path2D(geometry?.d ?? ""), bounds: geometry?.bounds ?? null };
    outlines.set(data, outline);
  }
  return outline;
}

const CANVAS_DEFAULTS = {
  lineWidth: 1,
  lineCap: "butt",
  lineJoin: "miter",
  miterLimit: 10,
  lineDashOffset: 0,
  globalAlpha: 1,
} as const;
const paths = new WeakMap<ShapeData, Path2D>();

// Same drawing as drawShapes (canvas/draw.ts) and the defaults of resolveStyle (core/style.ts): change
// them together. A copy, so that a page without path2draw/room keeps its bytes; only the words of a
// text go through fillTextLines itself, which every page already carries, and an image is the
// picture the drawing has decoded (none yet: not drawn).
function paintShapes(
  ctx: CanvasRenderingContext2D,
  shapes: readonly ShapeData[],
  drawing: Drawing,
): void {
  const order = (a: ShapeData, b: ShapeData) =>
    a.z !== b.z ? (a.z < b.z ? -1 : 1) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  for (const data of [...shapes].sort(order)) {
    if (data.hidden) continue;
    const { fillStyle, fillRule, strokeStyle, lineDash, ...rest } = data.style;
    if (data.image) {
      const picture = imageSource(drawing, data.image);
      if (!picture) continue;
      ctx.save();
      if (data.transform) ctx.transform(...data.transform);
      ctx.globalAlpha = rest.globalAlpha ?? 1;
      ctx.drawImage(picture, 0, 0, data.image.width, data.image.height);
      ctx.restore();
      continue;
    }
    if (data.text) {
      if (fillStyle === undefined) continue;
      ctx.save();
      if (data.transform) ctx.transform(...data.transform);
      ctx.globalAlpha = rest.globalAlpha ?? 1;
      ctx.fillStyle = fillStyle;
      fillTextLines(ctx, data.text);
      ctx.restore();
      continue;
    }
    const path = paths.get(data) ?? new Path2D(data.d);
    paths.set(data, path);
    ctx.save();
    if (data.transform) ctx.transform(...data.transform);
    Object.assign(ctx, CANVAS_DEFAULTS, rest);
    ctx.setLineDash(lineDash ?? []);
    if (fillStyle !== undefined) {
      ctx.fillStyle = fillStyle;
      ctx.fill(path, fillRule);
    }
    if (strokeStyle !== undefined) {
      ctx.strokeStyle = strokeStyle;
      ctx.stroke(path);
    }
    ctx.restore();
  }
}

const FONT = "12px system-ui, sans-serif";
const OUTLINE_WIDTH = 3;
const ARROW_D = "M0 0L0 16L4 12.2L7 19L9.6 17.9L6.7 11.3L11.8 11.3Z";
let arrow: Path2D | undefined;

function tag(
  ctx: CanvasRenderingContext2D,
  ink: Ink,
  name: string,
  x: number,
  y: number,
  unitsPerPixel: number,
  drawing: Drawing,
  cursor = false,
) {
  const { a, d, e, f } = ctx.getTransform();
  const edge = Number.isFinite(drawing.width) ? 0 : Number.NEGATIVE_INFINITY;
  const left = Math.max(edge, -e / a);
  const top = Math.max(edge, -f / d);
  const right = Math.min(drawing.width, (ctx.canvas.width - e) / a);
  const bottom = Math.min(drawing.height, (ctx.canvas.height - f) / d);
  const available = (right - left) / unitsPerPixel;
  if (available <= 10 || x < left || x > right || y < top || y > bottom) return;

  ctx.save();
  ctx.font = FONT;
  ctx.textBaseline = "middle";
  const width = Math.min(ctx.measureText(name).width + 10, available);
  const maxX = right - width * unitsPerPixel;
  const maxY = bottom - 18 * unitsPerPixel;
  const beside = x + 10 * unitsPerPixel;
  const below = y + 16 * unitsPerPixel;
  const tagX = cursor ? (beside <= maxX ? beside : x - (width + 4) * unitsPerPixel) : x;
  const tagY = cursor && below <= maxY ? below : y - 20 * unitsPerPixel;
  ctx.translate(Math.max(left, Math.min(maxX, tagX)), Math.max(top, Math.min(maxY, tagY)));
  ctx.scale(unitsPerPixel, unitsPerPixel);
  ctx.fillStyle = ink.tag;
  ctx.beginPath();
  ctx.roundRect(0, 0, width, 18, 4);
  ctx.fill();
  ctx.fillStyle = ink.text;
  ctx.fillText(name, 5, 9.5, width - 10);
  ctx.restore();
}

export function paintPeers(
  ctx: CanvasRenderingContext2D,
  unitsPerPixel: number,
  drawing: Drawing,
  peers: Iterable<Peer>,
): void {
  const all = [...peers];
  for (const peer of all) {
    const shown = peer.editing.flatMap(([, data]) => data ?? []);
    if (shown.length > 0) paintShapes(ctx, shown, drawing);
  }
  const taken = new Set<string>();
  const tags: [Ink, string, number, number][] = [];
  const cursors: [Peer, Ink][] = [];
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const peer of all) {
    const ink = inkOfPeer(peer);
    if (peer.cursor) cursors.push([peer, ink]);
    const edited = new Map(peer.editing);
    const ids = [...new Set([...peer.selected, ...edited.keys()])].filter((id) => !taken.has(id));
    for (const id of ids) taken.add(id);
    const there = ids.filter((id) => !edited.get(id));
    const outlined = [
      ...(there.length > 0 ? drawing.getByIds(there) : []),
      ...ids.flatMap((id) => edited.get(id) ?? []),
    ];
    let left = Number.POSITIVE_INFINITY;
    let top = Number.POSITIVE_INFINITY;
    ctx.strokeStyle = ink.color;
    ctx.lineWidth = OUTLINE_WIDTH * unitsPerPixel;
    for (const data of outlined) {
      if (data.hidden) continue;
      const { path, bounds } = outlineOf(data);
      ctx.stroke(path);
      if (bounds) {
        left = Math.min(left, bounds.x);
        top = Math.min(top, bounds.y);
      }
    }
    if (peer.name && Number.isFinite(left)) tags.push([ink, peer.name, left, top]);
  }
  for (const [ink, name, x, y] of tags) tag(ctx, ink, name, x, y, unitsPerPixel, drawing);
  for (const [{ cursor, name }, ink] of cursors) {
    if (!cursor) continue;
    arrow ??= new Path2D(ARROW_D);
    ctx.save();
    ctx.translate(cursor.x, cursor.y);
    ctx.scale(unitsPerPixel, unitsPerPixel);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#fff";
    ctx.stroke(arrow);
    ctx.fillStyle = ink.color;
    ctx.fill(arrow);
    ctx.restore();
    if (name) tag(ctx, ink, name, cursor.x, cursor.y, unitsPerPixel, drawing, true);
  }
}
