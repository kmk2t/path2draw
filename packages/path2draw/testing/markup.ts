/**
 * Values for the tests of the SVG export: each tries to leave the place it is written to (an
 * attribute, a text, the `<style>`, `url(#…)`) and to add an element, an attribute or a rule.
 */
export const ATTACKS = [
  '"><script>alert(1)</script><g x="',
  "'><script>alert(1)</script><g x='",
  '" onload="alert(1)',
  "</style><script>alert(1)</script><style>",
  "a{}}*{fill:url(//example.com/a)}@media all{@keyframes b",
  "a) url(//example.com/a",
  "a;background:url(//example.com/a)",
  "&quot;&#34;]]><!--",
];

/**
 * The elements of an SVG with the names of their attributes, one a line, so that a value that adds
 * markup changes them. Throws where the SVG is not well-formed, which a browser may read in its own way.
 */
export function outlineOf(svg: string): string {
  const open: string[] = [];
  const lines: string[] = [];
  const [before, ...parts] = svg.split("<");
  if (before || /&(?!(?:#\d+|amp|lt|gt|quot);)/.test(svg)) throw new Error("not well-formed");
  for (const part of parts) {
    const [tag = "", text, ...more] = part.split(">");
    const [, close, name, attributes = "", empty] =
      /^(\/?)([a-zA-Z]+)((?: [\w:-]+="[^"]*")*)(\/?)$/.exec(tag) ?? [];
    if (!name || text === undefined || more.length) throw new Error(`not well-formed: <${part}`);
    if (close) {
      if (open.pop() !== name) throw new Error(`</${name}> closes another element`);
      continue;
    }
    const names = [...attributes.matchAll(/ ([\w:-]+)="/g)].map(([, one]) => one);
    lines.push([...open, name, ...names].join(" "));
    if (!empty) open.push(name);
  }
  if (open.length) throw new Error(`not closed: ${open.join(" ")}`);
  return lines.join("\n");
}

/** The ids in an SVG, and the ids that its `url(#…)` point to, read as CSS reads them. */
export function linksOf(svg: string): { ids: string[]; links: string[] } {
  const all = new DOMParser().parseFromString(svg, "image/svg+xml").getElementsByTagName("*");
  const attributes = Array.from(all).flatMap((one) => Array.from(one.attributes));
  return {
    ids: attributes.filter(({ name }) => name === "id").map(({ value }) => value),
    links: attributes.flatMap(({ value }) => {
      const [, link] = /^url\(#((?:[\w-]|\\.)+)\)$/.exec(value) ?? [];
      return link ? [link.replace(/\\(.)/g, "$1")] : [];
    }),
  };
}
