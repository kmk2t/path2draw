export type Theme = "light" | "dark";

type Rgb = readonly [red: number, green: number, blue: number];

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
    const [red = 0, green = 0, blue = 0] = (digits.match(/[\da-f]{2}/g) ?? []).map(
      (pair) => Number.parseInt(pair, 16) / 255,
    );
    return [red, green, blue];
  }
  const [, ...values] =
    /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*[\d.]+%?)?\s*\)$/.exec(color) ??
    [];
  const [red = Number.NaN, green = 0, blue = 0] = values.map((value) =>
    Math.min(1, Number(value) / 255),
  );
  const rgb: Rgb = [red, green, blue];
  return rgb.every(Number.isFinite) ? rgb : undefined;
}

const linear = (value: number): number =>
  value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;

const luminanceOf = ([red, green, blue]: Rgb): number =>
  0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);

/** The theme a drawing was made for: a dark one when its background is dark. */
export function themeOf(background: string | undefined): Theme {
  const color = background === undefined ? undefined : parse(background);
  const AS_FAR_FROM_BLACK_AS_FROM_WHITE = 0.18;
  return color && luminanceOf(color) < AS_FAR_FROM_BLACK_AS_FROM_WHITE ? "dark" : "light";
}
