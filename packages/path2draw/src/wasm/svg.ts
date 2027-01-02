import { element } from "../svg/markup.ts";
import { checkedOptions, notFinite, type RenderToSVGOptions } from "../svg/render-svg.ts";
import type { Reader } from "./codec.ts";
import type { DrawingModule } from "./module.ts";

const NOTHING_MOVES = 1;
const NOT_FINITE = 3;
const THEMES = ["light", "dark", "auto"] as const;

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
