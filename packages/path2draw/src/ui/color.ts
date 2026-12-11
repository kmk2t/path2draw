export interface RgbaColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

let probe: CanvasRenderingContext2D | null | undefined;

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));

const clampByte = (value: number): number => Math.round(clamp(value, 0, 255));

function getProbe(): CanvasRenderingContext2D | null {
  if (probe === undefined && typeof document !== "undefined") {
    probe = document.createElement("canvas").getContext("2d");
  }
  return probe ?? null;
}

export function parseColor(css: string): RgbaColor | null {
  if (typeof css !== "string") return null;
  const trimmed = css.trim();
  if (!trimmed) return null;
  const ctx = getProbe();
  if (!ctx) return null;

  // Probe against two distinct sentinel colors because Canvas 2D ignores invalid fillStyle assignments.
  ctx.fillStyle = "#000000";
  ctx.fillStyle = trimmed;
  const first = String(ctx.fillStyle);
  ctx.fillStyle = "#ffffff";
  ctx.fillStyle = trimmed;
  if (first !== String(ctx.fillStyle)) return null;

  if (first[0] === "#") {
    const n = Number.parseInt(first.slice(1), 16);
    if (first.length === 7) return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
    if (first.length === 9) {
      return { r: (n >>> 24) & 255, g: (n >> 16) & 255, b: (n >> 8) & 255, a: (n & 255) / 255 };
    }
  }

  const m =
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(
      first,
    );
  if (!m) return null;
  const rawA = m[4];
  const a = !rawA ? 1 : clamp(Number.parseFloat(rawA) / (rawA.endsWith("%") ? 100 : 1), 0, 1);
  return {
    r: clampByte(Number.parseFloat(m[1] ?? "0")),
    g: clampByte(Number.parseFloat(m[2] ?? "0")),
    b: clampByte(Number.parseFloat(m[3] ?? "0")),
    a,
  };
}

export function toHex(color: RgbaColor): string {
  return `#${[color.r, color.g, color.b]
    .map((n) => clampByte(n).toString(16).padStart(2, "0"))
    .join("")}`;
}

export function toCssColor(color: RgbaColor): string {
  const a = clamp(color.a, 0, 1);
  return a >= 1
    ? toHex(color)
    : `rgba(${clampByte(color.r)}, ${clampByte(color.g)}, ${clampByte(color.b)}, ${Number(a.toFixed(4))})`;
}

export interface HslaColor {
  readonly h: number;
  readonly s: number;
  readonly l: number;
  readonly a: number;
}

export type ColorFormat = "hex" | "rgb" | "hsl";

export function rgbToHsl({ r, g, b, a }: RgbaColor): HslaColor {
  const [R = 0, G = 0, B = 0] = [r, g, b].map((n) => clamp(n, 0, 255) / 255);
  const max = Math.max(R, G, B);
  const d = max - Math.min(R, G, B);
  const l = (max + Math.min(R, G, B)) / 2;
  let h = 0;
  if (d) {
    h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s: d ? (d / (1 - Math.abs(2 * l - 1))) * 100 : 0, l: l * 100, a };
}

export function hslToRgb({ h, s, l, a }: HslaColor): RgbaColor {
  const S = clamp(s, 0, 100) / 100;
  const L = clamp(l, 0, 100) / 100;
  const H = ((Number.isFinite(h) ? h % 360 : 0) + 360) % 360;
  const channel = (n: number) => {
    const k = (n + H / 30) % 12;
    return clampByte((L - S * Math.min(L, 1 - L) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255);
  };
  return { r: channel(0), g: channel(8), b: channel(4), a: clamp(a, 0, 1) };
}

export function formatColor(color: RgbaColor, format: ColorFormat): string {
  const a = clamp(color.a, 0, 1);
  const tail = a < 1 ? `, ${Number(a.toFixed(4))}` : "";
  if (format === "rgb") {
    return `${a < 1 ? "rgba" : "rgb"}(${clampByte(color.r)}, ${clampByte(color.g)}, ${clampByte(color.b)}${tail})`;
  }
  if (format === "hsl") {
    const { h, s, l } = rgbToHsl(color);
    return `${a < 1 ? "hsla" : "hsl"}(${Math.round(h)}, ${Math.round(s)}%, ${Math.round(l)}%${tail})`;
  }
  return a < 1
    ? toHex(color) +
        clampByte(a * 255)
          .toString(16)
          .padStart(2, "0")
    : toHex(color);
}

export function sameColor(a: string | undefined, b: string | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  if (a.trim().toLowerCase() === b.trim().toLowerCase()) return true;
  const pa = parseColor(a);
  const pb = parseColor(b);
  return (
    pa !== null &&
    pb !== null &&
    pa.r === pb.r &&
    pa.g === pb.g &&
    pa.b === pb.b &&
    Math.round(pa.a * 255) === Math.round(pb.a * 255)
  );
}
