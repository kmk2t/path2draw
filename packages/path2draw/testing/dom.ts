import { DOMParser, XMLSerializer } from "@xmldom/xmldom";

/** What the SVG export uses of a browser, for the tests in Node. The tests of `demo/` run it in real browsers. */
Object.assign(globalThis, {
  DOMParser,
  XMLSerializer,
  CSS: { escape: (name: string) => name.replace(/[^\w-]/g, "\\$&") },
});
