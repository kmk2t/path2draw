export type Theme = "light" | "dark";

interface Rgb {
  readonly rgb: readonly [red: number, green: number, blue: number];
  readonly alpha: string;
}

const NAMED: Readonly<Record<string, string>> = {
  black: "#000",
  white: "#fff",
  gray: "#808080",
  grey: "#808080",
  silver: "#c0c0c0",
  dimgray: "#696969",
  dimgrey: "#696969",
  darkgray: "#a9a9a9",
  darkgrey: "#a9a9a9",
  lightgray: "#d3d3d3",
  lightgrey: "#d3d3d3",
  whitesmoke: "#f5f5f5",
  red: "#f00",
  maroon: "#800000",
  yellow: "#ff0",
  olive: "#808000",
  lime: "#0f0",
  green: "#008000",
  aqua: "#0ff",
  cyan: "#0ff",
  teal: "#008080",
  blue: "#00f",
  navy: "#000080",
  fuchsia: "#f0f",
  magenta: "#f0f",
  purple: "#800080",
  orange: "#ffa500",
};

/** Reads a hex color, `rgb()` and a common name: this has to work without a DOM. */
function parse(css: string): Rgb | undefined {
  const text = css.trim().toLowerCase();
  const color = Object.hasOwn(NAMED, text) ? (NAMED[text] as string) : text;
  if (/^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.test(color)) {
    const digits = color.length < 6 ? color.replace(/[\da-f]/g, "$&$&") : color;
    const [red = 0, green = 0, blue = 0, alpha = 255] = (digits.match(/[\da-f]{2}/g) ?? []).map(
      (pair) => Number.parseInt(pair, 16),
    );
    return {
      rgb: [red / 255, green / 255, blue / 255],
      alpha: alpha === 255 ? "" : `${Math.round((alpha / 255) * 1000) / 1000}`,
    };
  }
  const [, red, green, blue, alpha = ""] =
    /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(color) ??
    [];
  const rgb = [red, green, blue].map((value) => Math.min(1, Number(value) / 255));
  if (!rgb.every(Number.isFinite)) return undefined;
  return { rgb: rgb as [number, number, number], alpha };
}

export type Rgba = readonly [red: number, green: number, blue: number, alpha: number];

/** The numbers (0 to 1) of a color, without a DOM; `undefined` for one that `parse` does not read. */
export function rgbaOf(css: string): Rgba | undefined {
  const color = parse(css);
  if (!color) return undefined;
  const { rgb, alpha } = color;
  const share = alpha ? Number.parseFloat(alpha) / (alpha.endsWith("%") ? 100 : 1) : 1;
  return [...rgb, Math.min(1, share)];
}

const linear = (value: number): number =>
  value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;

const luminanceOf = ([red, green, blue]: Rgb["rgb"]): number =>
  0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);

/** The theme a drawing was made for: a dark one when its background is dark. */
export function themeOf(background: string | undefined): Theme {
  const color = background === undefined ? undefined : parse(background);
  const AS_FAR_FROM_BLACK_AS_FROM_WHITE = 0.18;
  return color && luminanceOf(color.rgb) < AS_FAR_FROM_BLACK_AS_FROM_WHITE ? "dark" : "light";
}

/**
 * The color for the other theme. Black, white and the grays change places, and so does every
 * color of the background; another color stays, unless it is too close to the new background, which
 * makes it lighter (or darker) until it can be seen. A color that cannot be read stays as it is.
 */
export function colorIn(theme: Theme, css: string, isBackground = false): string {
  const DARK_PAPER = 0.09;
  const MOST_COLOR_OF_A_GRAY = 0.15;
  const LEAST_CONTRAST = 3;
  const color = parse(css);
  if (!color) return css;
  let rgb: readonly number[] = color.rgb;
  const [least, most] = [Math.min(...rgb), Math.max(...rgb)];
  if (isBackground || most - least < MOST_COLOR_OF_A_GRAY) {
    const middle = (least + most) / 2;
    const turned =
      theme === "dark" ? 1 - (1 - DARK_PAPER) * middle : (1 - middle) / (1 - DARK_PAPER);
    rgb = rgb.map((value) => Math.max(0, Math.min(1, turned + value - middle)));
  } else {
    const end = theme === "dark" ? 1 : 0;
    const paper = theme === "dark" ? linear(DARK_PAPER) : 1;
    const isSeen = () => {
      const lights = [luminanceOf(rgb as unknown as Rgb["rgb"]), paper];
      return (Math.max(...lights) + 0.05) / (Math.min(...lights) + 0.05) >= LEAST_CONTRAST;
    };
    while (!isSeen()) rgb = rgb.map((value) => value + (end - value) * 0.05);
    if (rgb === color.rgb) return css;
  }
  const values = rgb.map((value) => Math.round(value * 255));
  return color.alpha
    ? `rgba(${values.join(",")},${color.alpha})`
    : `#${values.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}
