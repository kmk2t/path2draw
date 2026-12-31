/** The attributes of an element, in the order they are written; an `undefined` one is left out. */
export type Attributes = Readonly<Record<string, string | undefined>>;

const NAMESPACES: Readonly<Record<string, string>> = {
  "xml:space": "http://www.w3.org/XML/1998/namespace",
};

// biome-ignore lint/suspicious/noControlCharactersInRegex: these are the characters to leave out
const NOT_IN_XML = /[\0-\x08\v\f\x0e-\x1f\ud800-\udfff\ufffe\uffff]/gu;

/**
 * Leaves out the characters XML 1.0 cannot hold (control characters but tab, line feed and carriage
 * return, unpaired surrogates, U+FFFE and U+FFFF). `XMLSerializer` writes them as they are, and no
 * browser reads the SVG then.
 */
const readable = (value: string): string => value.replace(NOT_IN_XML, "");

let made: XMLDocument | undefined;

/** A document of its own, which loads no image and runs nothing. */
function blank(): XMLDocument {
  made ??= new DOMParser().parseFromString(
    '<svg xmlns="http://www.w3.org/2000/svg"/>',
    "image/svg+xml",
  );
  return made;
}

/** Makes an element of the SVG, with a text or with other elements in it. */
export function element(
  name: string,
  attributes: Attributes,
  content: string | readonly Element[] = [],
): Element {
  const one = blank().createElementNS("http://www.w3.org/2000/svg", name);
  for (const key in attributes) {
    const value = attributes[key];
    if (value !== undefined) one.setAttributeNS(NAMESPACES[key] ?? null, key, readable(value));
  }
  if (typeof content === "string") one.textContent = readable(content);
  else for (const child of content) one.appendChild(child);
  return one;
}

/** The value of an attribute that refers to the element with this id. */
export const linkTo = (id: string): string => `url(#${CSS.escape(id)})`;
