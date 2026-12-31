import { describe, expect, it } from "vitest";
import { ATTACKS, outlineOf } from "../../testing/markup.ts";
import { element, nameOf, textOf } from "./markup.ts";

describe("element", () => {
  it("writes the attributes in their order, without the undefined ones", () => {
    expect(element("a", { y: "1", x: undefined, b: "" })).toBe('<a y="1" b=""/>');
  });

  it("closes itself only without content", () => {
    expect(element("a", {}, [])).toBe("<a></a>");
    expect(element("a", {}, textOf(""))).toBe("<a></a>");
    expect(element("a", {}, [element("b", {}), textOf("c")])).toBe("<a><b/>c</a>");
  });

  it("escapes every value and text", () => {
    expect(element("a", { b: `&<>"'` }, textOf(`&<>"'`))).toBe(
      '<a b="&#38;&#60;&#62;&#34;&#39;">&#38;&#60;&#62;&#34;&#39;</a>',
    );
    for (const attack of ATTACKS) {
      expect(outlineOf(element("a", { b: attack }, textOf(attack))), attack).toBe("a b");
    }
  });

  it("leaves out the characters XML 1.0 cannot hold, and keeps the pairs of surrogates", () => {
    expect(textOf("a\ufffeb\uffffc\ud800d\udc00e\u{1f600}f\ufffd")).toBe("abcde\u{1f600}f\ufffd");
  });
});

describe("nameOf", () => {
  it("keeps an id that is allowed, and leaves nothing of another that url() or CSS reads", () => {
    expect(nameOf("Az09_-")).toBe("Az09_-");
    for (const attack of ATTACKS) expect(nameOf(attack)).toMatch(/^[\w-]+$/);
  });
});
