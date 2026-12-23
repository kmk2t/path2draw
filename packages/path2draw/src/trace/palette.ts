import { findAreas } from "./areas.ts";
import {
  apartFrom,
  type Color,
  flatBorder,
  inkOnPaper,
  LEAST_CONTRAST,
  layOnBackdrop,
  type Pause,
  type Pixels,
} from "./ink.ts";

export interface Colored {
  readonly first: Uint8Array;
  readonly second: Uint8Array;
  readonly shareOfFirst: Uint8Array;
  readonly inks: number;
}

interface Picture {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  readonly empty: Uint8Array;
  readonly background: Color | null;
  readonly emptyIsDecided: boolean;
}

interface Bin {
  count: number;
  r: number;
  g: number;
  b: number;
}

const HALF_COVERED = 128;
const COVERED = 255;
const APART_COLORS = 48;
const SAME_AREA = 24;
const FEWEST_PIXELS = 8;

const squared = (a: Color, b: Color): number =>
  (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

const colorAt = (data: Uint8ClampedArray, at: number): Color => [
  data[at * 4] as number,
  data[at * 4 + 1] as number,
  data[at * 4 + 2] as number,
];

function clearPixels({ data }: Pixels): Uint8Array {
  const clear = new Uint8Array(data.length / 4);
  for (let at = 0; at < clear.length; at++) {
    clear[at] = (data[at * 4 + 3] as number) < HALF_COVERED ? 1 : 0;
  }
  return clear;
}

function isMostlyClearAround(clear: Uint8Array, width: number, height: number): boolean {
  const MOSTLY = 0.6;
  let seen = 0;
  let empty = 0;
  const look = (at: number) => {
    seen++;
    empty += clear[at] as number;
  };
  for (let x = 0; x < width; x++) {
    look(x);
    look((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    look(y * width);
    look(y * width + width - 1);
  }
  return empty >= seen * MOSTLY;
}

function isMostlyLight(data: Uint8ClampedArray): boolean {
  let light = 0;
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i] as number) + (data[i + 1] as number) + (data[i + 2] as number) > 3 * 128) light++;
  }
  return light * 8 > data.length;
}

async function photoOnEvenPaper(
  pixels: Pixels,
  clear: Uint8Array,
  smallest: number,
  pause: Pause,
): Promise<Picture | null> {
  const { data, width, height } = pixels;
  const papers = new Uint8Array(width * height);
  const ink = await inkOnPaper(pixels, pause, papers);
  if (!ink || (ink.inkIsLighter && isMostlyLight(data))) return null;
  const { inkIsLighter } = ink;
  const { label } = await findAreas(ink, width, height, smallest, pause);
  const even = new Uint8ClampedArray(data.length);
  const empty = new Uint8Array(width * height);
  const flip = inkIsLighter ? 255 : 0;
  for (let y = 0; y < height; y++) {
    for (let at = y * width; at < (y + 1) * width; at++) {
      const paper = Math.max(1, papers[at] as number);
      for (let i = at * 4; i < at * 4 + 3; i++) {
        even[i] = Math.abs(
          flip - Math.min(255, (Math.abs(flip - (data[i] as number)) * 255) / paper),
        );
      }
      empty[at] = clear[at] || !label[at] ? 1 : 0;
    }
    await pause();
  }
  const bare = 255 - flip;
  return {
    data: even,
    width,
    height,
    empty,
    background: [bare, bare, bare],
    emptyIsDecided: true,
  };
}

async function pictureOf(pixels: Pixels, smallest: number, pause: Pause): Promise<Picture | null> {
  const { data, width, height } = pixels;
  const clear = clearPixels(pixels);
  const flat = { data, width, height, empty: clear, emptyIsDecided: false };
  if (isMostlyClearAround(clear, width, height)) return { ...flat, background: null };
  layOnBackdrop(pixels);
  await pause();
  const border = flatBorder(pixels);
  return border
    ? { ...flat, background: border }
    : photoOnEvenPaper(pixels, clear, smallest, pause);
}

function isInsideArea({ data, width, height }: Picture, x: number, y: number): boolean {
  const own = (y * width + x) * 4;
  for (let dy = -2; dy <= 2; dy += 2) {
    const down = Math.min(height - 1, Math.max(0, y + dy));
    for (let dx = -2; dx <= 2; dx += 2) {
      const other = (down * width + Math.min(width - 1, Math.max(0, x + dx))) * 4;
      for (let c = 0; c < 4; c++) {
        const apart = (data[other + c] as number) - (data[own + c] as number);
        if (apart > SAME_AREA || apart < -SAME_AREA) return false;
      }
    }
  }
  return true;
}

function isMiddleOfThinLine(picture: Picture, x: number, y: number): boolean {
  const { data, width, height, empty, emptyIsDecided } = picture;
  const REACH = 3;
  const own = colorAt(data, y * width + x);
  const sideAt = (across: number, down: number): Color | "clear" | null => {
    if (across < 0 || down < 0 || across >= width || down >= height) return null;
    const at = down * width + across;
    return empty[at] && !emptyIsDecided ? "clear" : colorAt(data, at);
  };
  const standsOut = (from: Color | "clear" | null, to: Color | "clear" | null) => {
    if (!from || !to) return false;
    const unlike = (side: Color | "clear") =>
      side === "clear" || squared(side, own) >= APART_COLORS ** 2;
    if (!unlike(from) || !unlike(to)) return false;
    if (from === "clear" || to === "clear") return true;
    return onTheWay(from, to, own).apart >= APART_COLORS ** 2;
  };
  return (
    standsOut(sideAt(x - REACH, y), sideAt(x + REACH, y)) ||
    standsOut(sideAt(x, y - REACH), sideAt(x, y + REACH))
  );
}

function addTo(bins: Map<number, Bin>, [r, g, b]: Color): void {
  const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
  let bin = bins.get(key);
  if (!bin) {
    bin = { count: 0, r: 0, g: 0, b: 0 };
    bins.set(key, bin);
  }
  bin.count++;
  bin.r += r;
  bin.g += g;
  bin.b += b;
}

async function sampleColors(picture: Picture, inside: Uint8Array, pause: Pause) {
  const { data, width, height, empty, background } = picture;
  const areas = new Map<number, Bin>();
  const lines = new Map<number, Bin>();
  for (let y = 0; y < height; y++) {
    for (let x = 0, at = y * width; x < width; x++, at++) {
      if (empty[at]) continue;
      const isInside = isInsideArea(picture, x, y);
      inside[at] = isInside ? 1 : 0;
      if (background && apartFrom(data, at * 4, background) < LEAST_CONTRAST) continue;
      if (isInside) addTo(areas, colorAt(data, at));
      else if (isMiddleOfThinLine(picture, x, y)) addTo(lines, colorAt(data, at));
    }
    await pause();
  }
  return { areas: [...areas.values()], lines: [...lines.values()] };
}

const meanOf = ({ count, r, g, b }: Bin): Color => [r / count, g / count, b / count];

function nearestOf(palette: readonly Color[], color: Color): number {
  let best = 0;
  let least = Infinity;
  for (let n = 0; n < palette.length; n++) {
    const apart = squared(palette[n] as Color, color);
    if (apart < least) {
      least = apart;
      best = n;
    }
  }
  return best;
}

function farApartColors(bins: readonly Bin[], most: number, background: Color | null): Color[] {
  const colors = bins.map(meanOf);
  const chosen: Color[] = [];
  const apart = colors.map((color) => (background ? squared(color, background) : Infinity));
  while (chosen.length < most) {
    let best = -1;
    let score = 0;
    bins.forEach(({ count }, i) => {
      const own = apart[i] as number;
      if (own < APART_COLORS ** 2) return;
      const worth = count * Math.min(own, 3 * 255 ** 2);
      if (worth > score) {
        score = worth;
        best = i;
      }
    });
    if (best < 0) break;
    const color = colors[best] as Color;
    chosen.push(color);
    colors.forEach((other, i) => {
      apart[i] = Math.min(apart[i] as number, squared(other, color));
    });
  }
  return chosen;
}

function settled(bins: readonly Bin[], seeds: Color[], background: Color | null) {
  const ROUNDS = 6;
  const fixed = background ? 1 : 0;
  let inks = seeds.map((color) => ({ color, count: 0 }));
  for (let round = 0; round < ROUNDS && inks.length; round++) {
    const palette = [...(background ? [background] : []), ...inks.map((ink) => ink.color)];
    const sums = palette.map(() => ({ count: 0, r: 0, g: 0, b: 0 }));
    for (const bin of bins) {
      const sum = sums[nearestOf(palette, meanOf(bin))] as Bin;
      sum.count += bin.count;
      sum.r += bin.r;
      sum.g += bin.g;
      sum.b += bin.b;
    }
    inks = sums
      .slice(fixed)
      .filter((sum) => sum.count)
      .map((sum) => ({ color: meanOf(sum), count: sum.count }));
  }
  return inks;
}

function isShadeOf(color: Color, ink: Color, picture: Picture): boolean {
  const { background, emptyIsDecided } = picture;
  if (squared(color, ink) < APART_COLORS ** 2) return true;
  if (background && onTheWay(background, ink, color).apart < APART_COLORS ** 2) return true;
  if (!emptyIsDecided || !background) return false;
  const dark: Color = [255 - background[0], 255 - background[1], 255 - background[2]];
  const beyond: Color = [
    dark[0] + (ink[0] - dark[0]) * 0.5,
    dark[1] + (ink[1] - dark[1]) * 0.5,
    dark[2] + (ink[2] - dark[2]) * 0.5,
  ];
  return onTheWay(beyond, ink, color).apart < APART_COLORS ** 2;
}

function isInOtherLight(color: Color, ink: Color, picture: Picture): boolean {
  const DIMMEST = 0.75;
  const { background, emptyIsDecided } = picture;
  if (!emptyIsDecided || !background) return false;
  const faintest = (of: Color): Color => [
    background[0] + (of[0] - background[0]) * DIMMEST,
    background[1] + (of[1] - background[1]) * DIMMEST,
    background[2] + (of[2] - background[2]) * DIMMEST,
  ];
  return (
    onTheWay(faintest(ink), ink, color).apart < (APART_COLORS / 2) ** 2 ||
    onTheWay(faintest(color), color, ink).apart < (APART_COLORS / 2) ** 2
  );
}

function colorsOfAreas(bins: readonly Bin[], most: number, picture: Picture): Color[] {
  const WEAK = 0.15;
  const { background } = picture;
  const inks = settled(bins, farApartColors(bins, most, background), background);
  inks.sort((a, b) => b.count - a.count);
  const kept: { color: Color; count: number }[] = [];
  for (const ink of inks) {
    const { color, count } = ink;
    if (count < FEWEST_PIXELS) continue;
    if (background && squared(background, color) < APART_COLORS ** 2) continue;
    const isTaken = kept.some(
      (other) =>
        squared(other.color, color) < APART_COLORS ** 2 ||
        isInOtherLight(color, other.color, picture) ||
        (picture.emptyIsDecided &&
          count < other.count * WEAK &&
          isShadeOf(color, other.color, picture)),
    );
    if (!isTaken) kept.push(ink);
  }
  return kept.map((ink) => ink.color);
}

function isBlendOfTwo(color: Color, inks: readonly Color[]): boolean {
  return inks.some((from, i) =>
    inks.slice(i + 1).some((to) => onTheWay(from, to, color).apart < APART_COLORS ** 2),
  );
}

async function addColorsOfThinLines(
  bins: readonly Bin[],
  inks: Color[],
  most: number,
  picture: Picture,
  pause: Pause,
): Promise<void> {
  const { background } = picture;
  const from = background ?? [255, 255, 255];
  const strongestFirst = bins
    .map((bin) => ({ bin, color: meanOf(bin) }))
    .sort((a, b) => squared(from, b.color) - squared(from, a.color));
  const rejected: Color[] = [];
  for (const { color } of strongestFirst) {
    if (inks.length >= most) return;
    if (inks.some((ink) => isShadeOf(color, ink, picture)) || isBlendOfTwo(color, inks)) continue;
    if (rejected.some((other) => squared(other, color) < (APART_COLORS / 4) ** 2)) continue;
    await pause();
    const alike = { count: 0, r: 0, g: 0, b: 0 };
    for (const { bin, color: other } of strongestFirst) {
      if (squared(other, color) >= APART_COLORS ** 2) continue;
      alike.count += bin.count;
      alike.r += bin.r;
      alike.g += bin.g;
      alike.b += bin.b;
    }
    const mean = meanOf(alike);
    const isNew =
      alike.count >= 2 * FEWEST_PIXELS &&
      !inks.some((ink) => isShadeOf(mean, ink, picture)) &&
      !isBlendOfTwo(mean, inks);
    if (isNew) inks.push(mean);
    else rejected.push(color);
  }
}

function onTheWay(from: Color, to: Color, color: Color): { share: number; apart: number } {
  const way = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
  const length = way[0] ** 2 + way[1] ** 2 + way[2] ** 2 || 1;
  const along =
    ((color[0] - from[0]) * way[0] +
      (color[1] - from[1]) * way[1] +
      (color[2] - from[2]) * way[2]) /
    length;
  const share = Math.min(1, Math.max(0, along));
  const at: Color = [from[0] + way[0] * share, from[1] + way[1] * share, from[2] + way[2] * share];
  return { share, apart: squared(at, color) };
}

const AROUND = [1, 2, 4].flatMap((far) =>
  [-1, 0, 1].flatMap((dy) =>
    [-1, 0, 1].flatMap((dx) => (dx || dy ? [[dx * far, dy * far] as const] : [])),
  ),
);

async function labelPixels(
  picture: Picture,
  inside: Uint8Array,
  inks: readonly Color[],
  pause: Pause,
): Promise<Colored> {
  const MIXED = 32;
  const { data, width, height, empty, background, emptyIsDecided } = picture;
  const palette: readonly (Color | null)[] = [background, ...inks];
  const nearestInk = (color: Color) => nearestOf(inks, color) + 1;
  const isFarFromEveryInk = (color: Color) =>
    squared(inks[nearestInk(color) - 1] as Color, color) >= APART_COLORS ** 2;
  const inkPaledTo = (color: Color) => {
    if (!background || !isFarFromEveryInk(color)) return nearestInk(color);
    const off = inks.map((ink) => onTheWay(background, ink, color).apart);
    return off.indexOf(Math.min(...off)) + 1;
  };
  const nearest = (color: Color, ink = inkPaledTo(color)) => {
    if (!background || emptyIsDecided) return ink;
    return squared(background, color) <= squared(inks[ink - 1] as Color, color) ? 0 : ink;
  };
  const first = new Uint8Array(width * height);
  const second = new Uint8Array(width * height);
  const shareOfFirst = new Uint8Array(width * height).fill(COVERED);
  let lastColor = -1;
  let lastLabel = 0;
  for (let y = 0; y < height; y++) {
    for (let at = y * width; at < (y + 1) * width; at++) {
      if (empty[at] || !inside[at]) continue;
      const i = at * 4;
      const own =
        ((data[i] as number) << 16) | ((data[i + 1] as number) << 8) | (data[i + 2] as number);
      if (own !== lastColor) {
        lastColor = own;
        lastLabel = nearest(colorAt(data, at));
      }
      first[at] = lastLabel;
    }
    await pause();
  }

  const near: number[] = [];
  const look = (x: number, y: number) => {
    near.length = 0;
    for (const [dx, dy] of AROUND) {
      const across = x + dx;
      const down = y + dy;
      if (across < 0 || down < 0 || across >= width || down >= height) continue;
      const at = down * width + across;
      if (!empty[at] && !inside[at]) continue;
      const label = first[at] as number;
      if (!near.includes(label)) near.push(label);
    }
  };

  const inkAtEdge = (color: Color) => {
    const beside = near.filter((n) => n > 0);
    if (near.includes(0) || !beside.length || !isFarFromEveryInk(color)) return inkPaledTo(color);
    return beside[
      nearestOf(
        beside.map((n) => inks[n - 1] as Color),
        color,
      )
    ] as number;
  };

  const label = (at: number) => {
    const color = colorAt(data, at);
    let least = MIXED ** 2;
    let from = -1;
    let to = -1;
    let share = 0;
    for (let i = 0; i < near.length; i++) {
      for (let j = i + 1; j < near.length; j++) {
        const a = palette[near[i] as number];
        const b = palette[near[j] as number];
        if (!a || !b) continue;
        const mix = onTheWay(a, b, color);
        if (mix.apart > least) continue;
        least = mix.apart;
        from = near[i] as number;
        to = near[j] as number;
        share = mix.share;
      }
    }
    if (from < 0) {
      to = nearest(color, inkAtEdge(color));
      from = to && near.includes(0) ? 0 : to;
      const under = palette[from];
      const over = palette[to];
      share = from !== to && under && over ? Math.max(0.5, onTheWay(under, over, color).share) : 1;
    }
    let [major, minor] = share >= 0.5 ? [to, from] : [from, to];
    let covered = Math.max(share, 1 - share);
    if (emptyIsDecided && !major) {
      [major, minor] = [minor || nearestInk(color), 0];
      covered = 0.5;
    }
    if (!background && major && near.includes(0)) {
      minor = 0;
      covered = Math.max(0.5, (data[at * 4 + 3] as number) / 255);
    }
    first[at] = major;
    second[at] = minor;
    shareOfFirst[at] = Math.min(COVERED - 1, Math.max(HALF_COVERED, Math.round(covered * COVERED)));
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0, at = y * width; x < width; x++, at++) {
      if (empty[at] || inside[at]) continue;
      look(x, y);
      label(at);
    }
    await pause();
  }
  return { first, second, shareOfFirst, inks: inks.length };
}

export async function findColors(
  pixels: Pixels,
  colors: number,
  smallest: number,
  pause: Pause,
): Promise<Colored | null> {
  const picture = await pictureOf(pixels, smallest, pause);
  if (!picture) return null;
  const inside = new Uint8Array(picture.width * picture.height);
  const { areas, lines } = await sampleColors(picture, inside, pause);
  const inks = colorsOfAreas(areas, colors - 1, picture);
  await addColorsOfThinLines(lines, inks, colors - 1, picture, pause);
  return inks.length ? labelPixels(picture, inside, inks, pause) : null;
}
