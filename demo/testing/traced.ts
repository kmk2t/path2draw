import type { ShapeDraft } from "path2draw";
import { type TraceImageOptions, traceImage } from "path2draw/trace";
import { server } from "vitest/browser";
import { bestRoundMs, machineNow, meanOf, type TimedRound } from "./speed.ts";

export type Picture = HTMLCanvasElement;
type Sample = () => Picture;

const pictures = new Map<Sample, Picture>();

export function drawnOnce(sample: Sample): Picture {
  const picture = pictures.get(sample) ?? sample();
  pictures.set(sample, picture);
  return picture;
}

interface Trace {
  shapes: readonly ShapeDraft[];
  round?: TimedRound;
}

const SIZE_WHOSE_SPEED_IS_JUDGED = 2000;

const isSpeedJudged = ({ width, height }: Picture) =>
  server.browser === "chromium" && Math.max(width, height) === SIZE_WHOSE_SPEED_IS_JUDGED;

async function traceNow(sample: Sample, options: TraceImageOptions): Promise<Trace> {
  const picture = drawnOnce(sample);
  if (!isSpeedJudged(picture)) return { shapes: await traceImage(picture, options) };
  const before = machineNow("shapes");
  const started = performance.now();
  const shapes = await traceImage(picture, options);
  const ms = performance.now() - started;
  return { shapes, round: { ms, machine: meanOf(before, machineNow("shapes")) } };
}

const traces = new Map<Sample, Map<string, Promise<Trace>>>();

function traceOnce(sample: Sample, options: TraceImageOptions): Promise<Trace> {
  const ofSample = traces.get(sample) ?? new Map<string, Promise<Trace>>();
  traces.set(sample, ofSample);
  const key = JSON.stringify(options);
  const trace = ofSample.get(key) ?? traceNow(sample, options);
  ofSample.set(key, trace);
  return trace;
}

export const tracedOnce = async (sample: Sample, options: TraceImageOptions = {}) =>
  (await traceOnce(sample, options)).shapes;

export function bestTraceMs(
  name: string,
  sample: Sample,
  options: TraceImageOptions,
  limitMs: number,
): Promise<number> {
  return bestRoundMs(name, limitMs, async (n) => {
    const { round } = await (n === 0 ? traceOnce(sample, options) : traceNow(sample, options));
    if (!round) throw new Error("the speed is judged in Chromium, with a picture of 2000 pixels");
    return round;
  });
}

export function blank({ width, height }: Pick<Picture, "width" | "height">, color = "#fff") {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  return ctx;
}

export const pixelsOf = (ctx: CanvasRenderingContext2D) =>
  ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data;

export function pixelsOnWhite(picture: Picture) {
  const ctx = blank(picture);
  ctx.drawImage(picture, 0, 0);
  return pixelsOf(ctx);
}

export function drawnOn(
  color: string,
  size: Pick<Picture, "width" | "height">,
  shapes: readonly ShapeDraft[],
) {
  const ctx = blank(size, color);
  for (const { d, style } of shapes) {
    const path = new Path2D(d as string);
    const { fillStyle, ...stroke } = style ?? {};
    Object.assign(ctx, fillStyle ? { fillStyle } : stroke);
    if (fillStyle) ctx.fill(path);
    else ctx.stroke(path);
  }
  return pixelsOf(ctx);
}

export type Look = (r: number, g: number, b: number) => number;

export const inkOrPaper: Look = (r) => (r < 128 ? 1 : 0);

const LOGO_COLORS = [
  [0xff, 0xff, 0xff],
  [0xe0, 0x31, 0x31],
  [0x19, 0x71, 0xc2],
  [0xfa, 0xb0, 0x05],
  [0x21, 0x25, 0x29],
] as const;

export const logoColor: Look = (r, g, b) => {
  let [nearest, least] = [0, Infinity];
  LOGO_COLORS.forEach(([ownR, ownG, ownB], n) => {
    const apart = (r - ownR) ** 2 + (g - ownG) ** 2 + (b - ownB) ** 2;
    if (apart < least) [nearest, least] = [n, apart];
  });
  return nearest;
};

export const penColor: Look = (r, g, b) => {
  const [low, high] = [Math.min(r, g, b), Math.max(r, g, b)];
  if (low > 250) return 0;
  if (high - low < high / 3) return 1;
  return high === r ? 2 : high === g ? 3 : 4;
};

export function looksOf(data: Uint8ClampedArray, look: Look): Int32Array {
  const looks = new Int32Array(data.length / 4);
  for (let i = 0; i < looks.length; i++) {
    looks[i] = look(data[i * 4] as number, data[i * 4 + 1] as number, data[i * 4 + 2] as number);
  }
  return looks;
}

const EDGE = 2;

function differentShareAwayFromEdges(truth: Int32Array, traced: Int32Array, width: number) {
  let different = 0;
  truth.forEach((own, i) => {
    if (traced[i] === own) return;
    for (let y = -EDGE; y <= EDGE; y++) {
      for (let x = -EDGE; x <= EDGE; x++) {
        const near = truth[i + y * width + x];
        if (near !== undefined && near !== own) return;
      }
    }
    different++;
  });
  return different / truth.length;
}

export const differentShare = (truth: Picture, traced: Uint8ClampedArray, look: Look): number =>
  differentShareAwayFromEdges(
    looksOf(pixelsOnWhite(truth), look),
    looksOf(traced, look),
    truth.width,
  );

export function seamsBetweenColors(truth: Picture, shapes: readonly ShapeDraft[]) {
  const { width } = truth;
  const color = looksOf(pixelsOnWhite(truth), logoColor);
  const onWhite = drawnOn("#fff", truth, shapes);
  const onBlack = drawnOn("#000", truth, shapes);
  const isBetweenColors = (own: number, i: number) => {
    let hasOther = false;
    for (let y = -EDGE; y <= EDGE; y++) {
      for (let x = -EDGE; x <= EDGE; x++) {
        const near = color[i + y * width + x] ?? 0;
        if (near === 0) return false;
        if (near !== own) hasOther = true;
      }
    }
    return hasOther;
  };
  let boundary = 0;
  let through = 0;
  color.forEach((own, i) => {
    if (!isBetweenColors(own, i)) return;
    boundary++;
    const isThrough = (c: number) =>
      Math.abs((onWhite[i * 4 + c] as number) - (onBlack[i * 4 + c] as number)) > 8;
    if ([0, 1, 2].some(isThrough)) through++;
  });
  return { boundary, through };
}
