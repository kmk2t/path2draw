import type { Field } from "./field.ts";
import type { Pause } from "./ink.ts";
import type { Inked } from "./inks.ts";
import { WIDEST_LINE } from "./lines.ts";
import {
  closed,
  dilated,
  distanceTo,
  eroded,
  inverted,
  opened,
  type Parts,
  partsOf,
  THIRDS_OF_PIXEL,
  withHolesFilled,
} from "./morph.ts";

export interface Fills {
  readonly owner: Uint8Array;
  readonly lines: ReadonlyMap<number, Uint8Array>;
}

interface Drawn {
  readonly ink: number;
  readonly mask: Uint8Array;
  readonly pixels: number;
  readonly lineWidth: number;
}

interface Joined extends Drawn {
  readonly joined: Uint8Array;
  readonly closing: number;
  readonly isPaint: boolean;
}

const GAP_TO_WIDTH = 2;
const WIDEST_GAP = 0.02;
const FACE_TO_WIDTH = 2.5;
const LEAST_COVERED = 0.4;
const DRAWN_OVER = 0.5;
const WIDE_TO_WIDTH = 6;
const PAINTED_SHARE = 0.25;
const SMALLEST_LINE = 8;
const THICKEST_LINE = 0.015;
const ROOM_PAINTED = 0.2;
const ROOM_TINTED = 0.02;
const SAME_HUE = 0.8;
const SMALLEST_ROOM = 0.0003;

const LEAST_FACE = 2;
const LEAST_BLOB = 1.5;

async function lineWidthOf(
  mask: Uint8Array,
  width: number,
  height: number,
  pause: Pause,
): Promise<number> {
  const SHARE_OF_THINNER = 0.3;
  const depth = await distanceTo(inverted(mask), width, height, pause);
  const DEEPEST = 4095;
  const histogram = new Uint32Array(DEEPEST + 1);
  let middles = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let at = y * width + 1; at < (y + 1) * width - 1; at++) {
      const own = depth[at] as number;
      if (
        !own ||
        own < (depth[at - 1] as number) ||
        own < (depth[at + 1] as number) ||
        own < (depth[at - width] as number) ||
        own < (depth[at + width] as number)
      ) {
        continue;
      }
      (histogram[Math.min(DEEPEST, own)] as number)++;
      middles++;
    }
  }
  await pause();
  let left = middles * SHARE_OF_THINNER;
  const usual = histogram.findIndex((count) => {
    left -= count;
    return left <= 0;
  });
  return Math.max(1, (2 * usual) / THIRDS_OF_PIXEL - 1);
}

async function drawnWith(
  ink: number,
  { label, black }: Inked,
  { width, height }: Field,
  pause: Pause,
): Promise<Drawn | undefined> {
  let mask = label.map((own) => (own === ink ? 1 : 0));
  const count = () => mask.reduce((sum, own) => sum + own, 0);
  const pixels = count();
  if (!pixels) return undefined;
  await pause();
  const widest = Math.max(width, height) * WIDEST_LINE;
  const lineWidth = Math.min(widest, await lineWidthOf(mask, width, height, pause));
  if (ink !== black) return { ink, mask, pixels, lineWidth };
  const bridged = await closed(mask, width, height, Math.max(1.5, lineWidth), pause);
  mask = mask.map((own, at) => (own || (bridged[at] && label[at]) ? 1 : 0));
  await pause();
  return { ink, mask, pixels: count(), lineWidth };
}

async function joinedOver(
  drawn: Drawn,
  { label }: Inked,
  { width, height }: Field,
  pause: Pause,
): Promise<Joined> {
  const { ink, mask, pixels, lineWidth } = drawn;
  const long = Math.max(width, height);
  const closing = Math.min(long * WIDEST_GAP, Math.max(1.5, (lineWidth * GAP_TO_WIDTH) / 2));
  const shut = await closed(mask, width, height, closing, pause);
  const wide = await opened(shut, width, height, (lineWidth * WIDE_TO_WIDTH) / 2, pause);
  const inWide = mask.reduce((sum, own, at) => sum + (own && wide[at] ? 1 : 0), 0);
  await pause();
  const staysOpen = ({ label: holeAt, sizes }: Parts) => {
    const drawnOver = new Uint32Array(sizes.length);
    for (let at = 0; at < label.length; at++) {
      if (label[at] && label[at] !== ink) (drawnOver[holeAt[at] as number] as number)++;
    }
    return (hole: number) => {
      const size = sizes[hole] as number;
      return size > (2 * closing) ** 2 && (drawnOver[hole] as number) < size * DRAWN_OVER;
    };
  };
  return {
    ...drawn,
    joined: await withHolesFilled(shut, width, height, pause, staysOpen),
    closing,
    isPaint: inWide >= pixels * PAINTED_SHARE || lineWidth >= long * THICKEST_LINE,
  };
}

async function facesOf(
  { mask, joined, lineWidth }: Joined,
  isBlack: boolean,
  { width, height }: Field,
  pause: Pause,
): Promise<Uint8Array | undefined> {
  const radius = Math.max(2, (lineWidth * FACE_TO_WIDTH) / 2);
  const core = await eroded(joined, width, height, radius, pause);
  const reach = isBlack ? radius : 2 * radius;
  const thick = await dilated(core, width, height, reach, pause);
  for (let at = 0; at < thick.length; at++) if (!joined[at]) thick[at] = 0;
  const faces = await partsOf(thick, width, height, pause);
  const covered = new Uint32Array(faces.sizes.length);
  for (let at = 0; at < mask.length; at++) {
    if (mask[at]) (covered[faces.label[at] as number] as number)++;
  }
  const isFace = faces.sizes.map(
    (size, face) =>
      face > 0 &&
      size >= LEAST_FACE * (2 * radius) ** 2 &&
      (covered[face] as number) >= size * LEAST_COVERED,
  );
  await pause();
  if (!isFace.includes(true)) return undefined;
  return thick.map((_, at) => (isFace[faces.label[at] as number] ? 1 : 0));
}

async function colorsOfRooms(
  rooms: Parts,
  colors: readonly Joined[],
  { label }: Inked,
  { a, b, width, height }: Field,
  pause: Pause,
): Promise<Uint8Array> {
  const count = rooms.sizes.length;
  const inks = Math.max(...colors.map(({ ink }) => ink)) + 1;
  const drawn = new Uint32Array(count * inks);
  const tints = new Float64Array(count * 2);
  const tintsOfInks = new Float64Array(256 * 2);
  for (let at = 0; at < label.length; at++) {
    if (at % width === 0) await pause();
    const ink = label[at] as number;
    const room = rooms.label[at] as number;
    (tintsOfInks[ink * 2] as number) += a[at] as number;
    (tintsOfInks[ink * 2 + 1] as number) += b[at] as number;
    (tints[room * 2] as number) += a[at] as number;
    (tints[room * 2 + 1] as number) += b[at] as number;
    if (ink < inks) (drawn[room * inks + ink] as number)++;
  }
  const joinedIn = new Uint32Array(count * inks);
  for (const { ink, joined } of colors) {
    for (let at = 0; at < joined.length; at++) {
      if (joined[at]) (joinedIn[(rooms.label[at] as number) * inks + ink] as number)++;
    }
    await pause();
  }
  const paint = new Uint8Array(count);
  rooms.sizes.forEach((size, room) => {
    if (!room || rooms.touchesBorder[room] || size < width * height * SMALLEST_ROOM) return;
    const [most] = colors
      .map(({ ink }) => ink)
      .sort((p, q) => (drawn[room * inks + q] as number) - (drawn[room * inks + p] as number)) as [
      number,
    ];
    if ((joinedIn[room * inks + most] as number) >= size * ROOM_PAINTED) {
      paint[room] = most;
      return;
    }
    const [x, y] = [tints[room * 2] as number, tints[room * 2 + 1] as number];
    const tint = Math.hypot(x, y);
    if (tint < size * ROOM_TINTED) return;
    let alike = SAME_HUE;
    for (const { ink } of colors) {
      const [inkX, inkY] = [tintsOfInks[ink * 2] as number, tintsOfInks[ink * 2 + 1] as number];
      const cos = (x * inkX + y * inkY) / (tint * Math.hypot(inkX, inkY) || 1);
      if (cos < alike) continue;
      alike = cos;
      paint[room] = ink;
    }
  });
  return paint;
}

async function paintRooms(
  outline: Uint8Array,
  colors: readonly Joined[],
  inked: Inked,
  field: Field,
  owner: Uint8Array,
  covered: Map<number, Uint8Array>,
  pause: Pause,
): Promise<void> {
  const UNDER_OUTLINE = 3;
  const { width, height } = field;
  const walls = await dilated(outline, width, height, 1, pause);
  const rooms = await partsOf(inverted(walls), width, height, pause, false);
  const paint = await colorsOfRooms(rooms, colors, inked, field, pause);
  for (const { ink } of colors) {
    if (!paint.includes(ink)) continue;
    const painted = walls.map((_, at) => (paint[rooms.label[at] as number] === ink ? 1 : 0));
    const wider = await dilated(painted, width, height, UNDER_OUTLINE, pause);
    const under = await withHolesFilled(wider, width, height, pause);
    const own = covered.get(ink) ?? new Uint8Array(width * height);
    for (let at = 0; at < under.length; at++) {
      if (!under[at] || !(painted[at] || walls[at])) continue;
      own[at] = 1;
      if (owner[at] !== inked.black) owner[at] = ink;
    }
    covered.set(ink, own);
    await pause();
  }
}

async function splitLinesFromBlobs(
  { ink, mask, lineWidth }: Drawn,
  covered: Uint8Array | undefined,
  { width, height }: Field,
  owner: Uint8Array,
  pause: Pause,
): Promise<Uint8Array> {
  const SHORTER_WHEN_THINNED = 0.5;
  const rest = mask.map((own, at) => (own && !covered?.[at] ? 1 : 0));
  const radius = Math.max(2, (lineWidth * FACE_TO_WIDTH) / 2);
  const solid = await opened(rest, width, height, radius, pause);
  const parts = await partsOf(solid, width, height, pause);
  const isBlob = parts.sizes.map(
    (size, part) => part > 0 && size >= LEAST_BLOB * (2 * radius) ** 2,
  );
  const isWide = solid.map((_, at) => (isBlob[parts.label[at] as number] ? 1 : 0));
  const rim = Math.max(2, lineWidth / 2);
  const blobs = isBlob.includes(true) ? await dilated(isWide, width, height, rim, pause) : isWide;
  const thin = rest.map((own, at) => (own && !blobs[at] ? 1 : 0));
  for (let at = 0; at < rest.length; at++) if (rest[at] && blobs[at]) owner[at] = ink;
  const pieces = await partsOf(thin, width, height, pause);
  for (let at = 0; at < thin.length; at++) {
    if ((pieces.sizes[pieces.label[at] as number] as number) < SMALLEST_LINE) thin[at] = 0;
  }
  const reach = Math.max(2, lineWidth) + lineWidth * SHORTER_WHEN_THINNED;
  const reaching = await dilated(thin, width, height, reach, pause);
  return reaching.map((own, at) => (own && mask[at] ? 1 : 0));
}

export async function findFills(inked: Inked, field: Field, pause: Pause): Promise<Fills> {
  const { width, height } = field;
  const { black } = inked;
  const owner = new Uint8Array(width * height);
  const nearest = new Uint16Array(width * height).fill(65535);
  const covered = new Map<number, Uint8Array>();
  const drawings: Joined[] = [];
  for (let ink = 1; ink < inked.colors.length; ink++) {
    const drawn = await drawnWith(ink, inked, field, pause);
    if (!drawn) continue;
    const joined = await joinedOver(drawn, inked, field, pause);
    drawings.push(joined);
    const faces = joined.isPaint ? await facesOf(joined, ink === black, field, pause) : undefined;
    if (!faces) continue;
    const underLines = Math.max(2, joined.lineWidth / 2);
    covered.set(ink, await dilated(faces, width, height, underLines, pause));
    const toInk = await distanceTo(joined.mask, width, height, pause);
    for (let at = 0; at < faces.length; at++) {
      if (!faces[at] || (toInk[at] as number) >= (nearest[at] as number)) continue;
      nearest[at] = toInk[at] as number;
      owner[at] = ink;
    }
    await pause();
  }
  const outline = drawings.find(({ ink }) => ink === black);
  const colors = drawings.filter(({ ink }) => ink !== black);
  if (outline && colors.length) {
    await paintRooms(outline.mask, colors, inked, field, owner, covered, pause);
  }
  const lines = new Map<number, Uint8Array>();
  for (const drawn of drawings) {
    lines.set(
      drawn.ink,
      await splitLinesFromBlobs(drawn, covered.get(drawn.ink), field, owner, pause),
    );
  }
  return { owner, lines };
}
