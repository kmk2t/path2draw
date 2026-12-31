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
  const TOKEN =
    /<(\/?)([a-zA-Z]+)((?: [\w:-]+="[^"<]*")*)(\/?)>|(?:[^<>&]|&(?:#\d+|amp|lt|gt|quot);)+/y;
  const open: string[] = [];
  const lines: string[] = [];
  while (TOKEN.lastIndex < svg.length) {
    const at = TOKEN.lastIndex;
    const [, close, name, attributes = "", empty] = TOKEN.exec(svg) ?? [];
    if (!TOKEN.lastIndex) throw new Error(`not well-formed: ${svg.slice(at, at + 80)}`);
    if (!name) continue;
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
