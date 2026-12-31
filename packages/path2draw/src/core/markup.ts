declare const escaped: unique symbol;

/**
 * A piece of the SVG with every value in it escaped. Only `element` and `textOf` make one, and
 * `element` takes no other content, so `tsc` fails where a string is written without them.
 */
export type Markup = string & { readonly [escaped]: true };

/** The attributes of an element, in the order they are written; an `undefined` one is left out. */
export type Attributes = Readonly<Record<string, string | undefined>>;

/**
 * Writes an element. The values are escaped here; the names are written as they are, so they come
 * from the code, never from a drawing. Without `content` the element closes itself.
 */
export function element(
  name: string,
  attributes: Attributes,
  content?: readonly Markup[] | Markup,
): Markup {
  let tag = `<${name}`;
  for (const key in attributes) {
    const value = attributes[key];
    if (value !== undefined) tag += ` ${key}="${escapeXml(value)}"`;
  }
  if (content === undefined) return `${tag}/>` as Markup;
  return `${tag}>${typeof content === "string" ? content : content.join("")}</${name}>` as Markup;
}

/** A text (the CSS of a `<style>` too) as the content of an element. */
export const textOf = (text: string): Markup => escapeXml(text) as Markup;

/**
 * Escapes a string for use in an attribute value or text, and leaves out the characters XML 1.0
 * cannot hold (control characters but tab, line feed and carriage return, unpaired surrogates,
 * U+FFFE and U+FFFF), which would make the SVG unreadable.
 */
function escapeXml(s: string): string {
  // Most values are numbers and names: one look at them is enough, and a big drawing has many
  if (!MAY_NEED_ESCAPING.test(s)) return s;
  return s.replace(NOT_IN_XML, "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** All but the printable characters of ASCII that are not `&`, `<`, `>`, `"` or `'` */
const MAY_NEED_ESCAPING = /[^ !#-%(-;=?-~]/;

// biome-ignore lint/suspicious/noControlCharactersInRegex: these are the characters to leave out
const NOT_IN_XML = /[\0-\x08\v\f\x0e-\x1f\ud800-\udfff\ufffe\uffff]/gu;

export const inHex = (c: string): string => `_${c.charCodeAt(0).toString(16)}`;

/**
 * The id of a shape for the ids and the names of the SVG, which are in `url(#…)` and in CSS too,
 * where escaping is not enough. An id that passed the check of the drawing stays as it is.
 */
export const nameOf = (id: string): string => id.replace(/[^\w-]/g, inHex);
