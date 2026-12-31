import { describe, expect, it } from "vitest";
import { ATTACKS, linksOf, outlineOf } from "../../testing/markup.ts";
import { element, linkTo } from "./markup.ts";

const written = (one: Element) => new XMLSerializer().serializeToString(one);

describe("element", () => {
  it("has the attributes in their order, without the undefined ones", () => {
    const one = element("a", { y: "1", x: undefined, b: "" });
    expect([...one.attributes].map(({ name, value }) => [name, value])).toEqual([
      ["y", "1"],
      ["b", ""],
    ]);
  });

  it("has a text or other elements in it", () => {
    expect(outlineOf(written(element("a", {}, [element("b", {}), element("c", {}, "d")])))).toBe(
      "a xmlns\na b\na c",
    );
    expect(element("a", {}, "<b/>").textContent).toBe("<b/>");
  });

  it("adds no markup from a value or a text", () => {
    for (const attack of ATTACKS) {
      const one = element("a", { b: attack }, attack);
      expect(outlineOf(written(one)).split(" ").sort(), attack).toEqual(["a", "b", "xmlns"]);
    }
  });

  it("leaves out the characters XML 1.0 cannot hold, and keeps the pairs of surrogates", () => {
    const value = "a\ufffeb\uffffc\ud800d\udc00e\u{1f600}f\ufffd\0\x1b\t";
    const one = element("a", { b: value }, value);
    expect(one.textContent).toBe("abcde\u{1f600}f\ufffd\t");
    expect(one.getAttribute("b")).toBe("abcde\u{1f600}f\ufffd\t");
  });
});

describe("linkTo", () => {
  it("keeps an id that is allowed, and ends only after the whole of another", () => {
    expect(linkTo("Az09_-")).toBe("url(#Az09_-)");
    for (const id of ATTACKS) {
      const svg = written(element("a", { id, mask: linkTo(id) }));
      expect(linksOf(svg), id).toEqual({ ids: [id], links: [id] });
    }
  });
});
