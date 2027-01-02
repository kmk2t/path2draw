import { element } from "../svg/markup.ts";
import type { Reader } from "./codec.ts";
import type { DrawingModule } from "./module.ts";

/** What `toSVG` takes. */
export interface RenderToSVGOptions {
  /** Number of decimal places for numbers (width, transform, stroke width, etc.) (0 to 20, default 6). `d` is written as is, without rounding */
  precision?: number;
  /** Which background the colors are for; left out, they are as drawn */
  theme?: "light" | "dark" | "auto" | undefined;
  /** `false` leaves the background out */
  background?: boolean | undefined;
}

const NOTHING_MOVES = 1;
const NOT_FINITE = 3;
const THEMES = ["light", "dark", "auto"] as const;

/** The options with their defaults, or an error */
function checkedOptions(options: RenderToSVGOptions) {
  const { precision = 6, theme, background = true } = options;
  if (!Number.isInteger(precision) || precision < 0 || precision > 20) {
    throw new RangeError("precision must be an integer from 0 to 20");
  }
  if (theme !== undefined && theme !== "light" && theme !== "dark" && theme !== "auto") {
    throw new TypeError('theme must be "light", "dark" or "auto"');
  }
  if (typeof background !== "boolean") throw new TypeError("background must be true or false");
  return { precision, theme, background };
}

const notFinite = (value: number): RangeError => new RangeError(`non-finite number: ${value}`);

/** Reads an element, whose names are there as text only the first time */
function readElement(from: Reader, names: string[]): Element {
  const name = (): string => {
    const at = from.byte();
    names[at] ??= from.text();
    return names[at];
  };
  const own = name();
  const attributes: Record<string, string> = {};
  for (let i = from.byte(); i > 0; i--) {
    const key = name();
    attributes[key] = from.text();
  }
  if (from.byte()) return element(own, attributes, from.text());
  const content = Array.from({ length: from.count() }, () => readElement(from, names));
  return element(own, attributes, content);
}

/** The drawing as an SVG. `plays`: it plays once, or again and again; `undefined` when nothing moves */
export function svgOf(
  module: DrawingModule,
  options: RenderToSVGOptions = {},
  plays?: boolean,
): string | undefined {
  const { precision, theme, background } = checkedOptions(options);
  if (plays !== undefined) module.joinParts();
  const code = module.callWithColors(
    (to) => {
      to.byte(precision);
      to.byte(theme ? THEMES.indexOf(theme) + 1 : 0);
      to.byte(background ? 1 : 0);
      to.byte(plays === undefined ? 0 : plays ? 2 : 1);
    },
    (bytes) => module.exports.svg(bytes),
  );
  if (code === NOTHING_MOVES) return undefined;
  const from = module.answer();
  if (code === NOT_FINITE) throw notFinite(from.number());
  return new XMLSerializer().serializeToString(readElement(from, []));
}
