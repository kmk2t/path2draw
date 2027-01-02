import { describe, expect, it } from "vitest";
import sample from "../../testing/fixtures/drawing-schema-1.json" with { type: "json" };
import { ATTACKS, linksOf, outlineOf } from "../../testing/markup.ts";
import { sampleScene } from "../../testing/scene.ts";
import { validationError } from "../../testing/validation-error.ts";
import { sceneAsData } from "../core/data.ts";
import type { Scene, Shape } from "../core/types.ts";
import { newModule } from "./shared.ts";
import { createWasmStore } from "./store.ts";
import { type RenderToSVGOptions, svgOf as svgIn } from "./svg.ts";

function renderToSVG(scene: Scene, options?: RenderToSVGOptions): string {
  const module = newModule();
  createWasmStore(module, sceneAsData(scene));
  return svgIn(module, options) as string;
}

describe("renderToSVG", () => {
  const base: Scene = { schema: 1, width: 10, height: 20, shapes: {} };
  const one = (shape: Partial<Shape> & { d?: string }): Scene => ({
    ...base,
    shapes: { a: { type: "path", id: "a", z: "G", d: "M0 0L1 1", style: {}, ...shape } as Shape },
  });

  it("is an empty <svg> for an empty scene", () => {
    expect(renderToSVG(base)).toBe(
      '<svg width="10" height="20" viewBox="0 0 10 20" xmlns="http://www.w3.org/2000/svg"/>',
    );
  });

  it("escapes attribute values (d, colors, background)", () => {
    const svg = renderToSVG({
      ...one({ d: 'M0 0"><script>alert(1)</script>&', style: { fillStyle: `red" onload="x'` } }),
      background: '"><x/>',
    });
    expect(svg).not.toContain("<script");
    expect(svg).not.toContain('onload="x');
    expect(svg).toContain("&quot;");
    expect(svg).toContain("&amp;");
  });

  it("Style mapping (lineDash → stroke-dasharray, globalAlpha → fill/stroke-opacity etc.)", () => {
    const svg = renderToSVG(
      one({
        transform: [1, 0, 0, 1, 5, 6],
        style: {
          fillStyle: "#f00",
          fillRule: "evenodd",
          strokeStyle: "#00f",
          lineWidth: 3,
          lineCap: "round",
          lineJoin: "bevel",
          miterLimit: 2,
          lineDash: [4, 2],
          lineDashOffset: 1,
          globalAlpha: 0.5,
        },
      }),
    );
    expect(svg).toContain('transform="matrix(1 0 0 1 5 6)"');
    expect(svg).toContain('fill="#f00" fill-rule="evenodd" fill-opacity="0.5"');
    expect(svg).toContain(
      'stroke="#00f" stroke-width="3" stroke-linecap="round" stroke-linejoin="bevel"',
    );
    expect(svg).toContain(
      'stroke-miterlimit="2" stroke-dasharray="4 2" stroke-dashoffset="1" stroke-opacity="0.5"',
    );
  });

  it("does not draw a shape with neither fill nor stroke. Omits an identity-matrix transform. Writes miterLimit's default of 10", () => {
    expect(renderToSVG(one({ style: {} }))).not.toContain("<path");
    const svg = renderToSVG(one({ transform: [1, 0, 0, 1, 0, 0], style: { strokeStyle: "#000" } }));
    expect(svg).not.toContain("transform");
    expect(svg).toContain('fill="none"');
    expect(svg).toContain('stroke-miterlimit="10"');
  });

  it("does not draw a hidden shape, and draws a locked one", () => {
    const scene: Scene = sampleScene();
    scene.shapes.a = { ...(scene.shapes.a as Shape), hidden: true };
    scene.shapes.b = { ...(scene.shapes.b as Shape), locked: true };
    const svg = renderToSVG(scene);
    expect(svg.match(/<path /g)?.length).toBe(1);
    expect(svg).toContain('stroke="#00f"');
    expect(svg).not.toContain('fill="#f00"');
  });

  it("draws every shape of a drawing saved with schema 1 (testing/fixtures/drawing-schema-1.json)", () => {
    expect(renderToSVG(sample as unknown as Scene).match(/<path /g)?.length).toBe(6);
  });

  it("orders by z", () => {
    const scene: Scene = {
      ...base,
      shapes: {
        t: { type: "path", id: "t", z: "V", d: "M1 1", style: { fillStyle: "#111" } },
        b: { type: "path", id: "b", z: "D", d: "M2 2", style: { fillStyle: "#222" } },
      },
    };
    const svg = renderToSVG(scene);
    expect(svg.indexOf("M2 2")).toBeLessThan(svg.indexOf("M1 1"));
  });

  it("rejects an invalid precision", () => {
    expect(() => renderToSVG(base, { precision: 21 })).toThrow(RangeError);
  });
});

describe("renderToSVG with a theme", () => {
  const path = (id: string, style: object) => ({
    id,
    type: "path" as const,
    z: id,
    d: "M0 0L1 1",
    style,
  });
  const scene = {
    schema: 2,
    width: 10,
    height: 20,
    background: "#fff",
    shapes: {
      a: path("a", { fillStyle: "#fab005", strokeStyle: "#000" }),
      b: path("b", { strokeStyle: "#000" }),
    },
  } as unknown as Scene;

  it("writes the colors as drawn without one, and with the one the drawing was made for", () => {
    const asDrawn = renderToSVG(scene);
    expect(asDrawn).toContain('stroke="#000"');
    expect(renderToSVG(scene, { theme: "light" })).toBe(asDrawn);
    const dark = { ...scene, background: "#000" };
    expect(renderToSVG(dark, { theme: "dark" })).toBe(renderToSVG(dark));
  });

  it("writes the colors for the other one", () => {
    const svg = renderToSVG(scene, { theme: "dark" });
    expect(svg).toContain('<rect width="10" height="20" fill="#171717"/>');
    expect(svg.match(/stroke="#ffffff"/g)).toHaveLength(2);
    expect(svg).toContain('fill="#fab005"');
    expect(svg).not.toMatch(/class|<style>/);
  });

  it("has both with auto: the attributes as drawn, and one rule for each color that changes", () => {
    const svg = renderToSVG(scene, { theme: "auto" });
    expect(svg).toContain(
      "<style>@media (prefers-color-scheme:dark){.p2d-dark-fill-171717{fill:#171717}.p2d-dark-stroke-ffffff{stroke:#ffffff}}</style>",
    );
    expect(svg.replace(/<style>.*<\/style>| class="[^"]*"/g, "")).toBe(renderToSVG(scene));
    expect(renderToSVG({ ...scene, background: "#000" }, { theme: "auto" })).toContain(
      "@media (prefers-color-scheme:light)",
    );
  });

  it("leaves the background out, and still knows which theme the drawing was made for", () => {
    const svg = renderToSVG(scene, { background: false, theme: "dark" });
    expect(svg).not.toContain("<rect");
    expect(svg).toContain('stroke="#ffffff"');
    expect(renderToSVG(scene, { background: true })).toBe(renderToSVG(scene));
  });

  it("refuses another theme or background", () => {
    expect(() => renderToSVG(scene, { theme: "blue" as never })).toThrow(TypeError);
    expect(() => renderToSVG(scene, { background: "#fff" as never })).toThrow(TypeError);
  });
});

describe("renderToSVG of a text", () => {
  const base: Scene = { schema: 2, width: 100, height: 100, shapes: {} };
  type Text = NonNullable<Extract<Shape, { type: "path" }>["text"]>;
  const textScene = (text: Partial<Text> = {}, shape: Partial<Shape> = {}): Scene => ({
    ...base,
    shapes: {
      t: {
        type: "path",
        id: "t",
        z: "V",
        d: "M0 0H50V24H0Z",
        style: { fillStyle: "#123" },
        text: { value: "Hi", size: 10, family: "monospace", ...text },
        ...shape,
      } as Shape,
    },
  });
  const body = (svg: string) => svg.replace(/^<svg [^>]*>|<\/svg>$/g, "");

  it("is a <text> in the fill color and the family, with one <tspan> per line on lines 1.2 × size apart", () => {
    expect(body(renderToSVG(textScene({ value: "Hi\nthere\n\nend" })))).toBe(
      '<text fill="#123" font-family="monospace" font-size="10" xml:space="preserve">' +
        '<tspan x="0" y="9.5">Hi</tspan>' +
        '<tspan x="0" y="21.5">there</tspan>' +
        '<tspan x="0" y="33.5"/>' +
        '<tspan x="0" y="45.5">end</tspan>' +
        "</text>",
    );
  });

  it("escapes the value, and leaves out the characters XML cannot hold", () => {
    const svg = renderToSVG(
      textScene({ value: "<script>alert('x')</script> & \"\u0000\u0007\u001b\"" }),
    );
    expect(svg).not.toContain("<script");
    expect(svg).toContain(`&lt;script&gt;alert('x')&lt;/script&gt; &amp; ""</tspan>`);
  });

  it("takes \\r\\n and \\r as line breaks too, and keeps spaces and tabs", () => {
    const svg = renderToSVG(textScene({ value: "  a\r\nb\rc\td " }));
    expect(svg.match(/<tspan [^>]*>[^<]*<\/tspan>/g)).toEqual([
      '<tspan x="0" y="9.5">  a</tspan>',
      '<tspan x="0" y="21.5">b</tspan>',
      '<tspan x="0" y="33.5">c\td </tspan>',
    ]);
  });

  it("writes the transform, the opacity and a size with its decimals", () => {
    const svg = renderToSVG(
      textScene(
        { size: 12.5, family: "serif" },
        { transform: [2, 0, 0, 2, 5, 6], style: { fillStyle: "red", globalAlpha: 0.5 } },
      ),
    );
    expect(svg).toContain(
      '<text transform="matrix(2 0 0 2 5 6)" fill="red" fill-opacity="0.5" font-family="serif" font-size="12.5" xml:space="preserve"><tspan x="0" y="11.875">Hi</tspan>',
    );
  });

  it("draws no outline, no box, and nothing without a fill or while hidden", () => {
    const outlined = renderToSVG(
      textScene({}, { style: { fillStyle: "#123", strokeStyle: "#f00", lineWidth: 3 } }),
    );
    expect(outlined).not.toContain("stroke");
    expect(outlined).not.toContain("<path");
    expect(body(renderToSVG(textScene({}, { style: { strokeStyle: "#f00" } })))).toBe("");
    expect(body(renderToSVG(textScene({}, { hidden: true })))).toBe("");
  });

  it("goes in the order of z with the other shapes", () => {
    const scene = textScene({}, { z: "M" });
    scene.shapes.a = { type: "path", id: "a", z: "A", d: "M1 1", style: { fillStyle: "#1" } };
    scene.shapes.b = { type: "path", id: "b", z: "Z", d: "M2 2", style: { fillStyle: "#2" } };
    expect(body(renderToSVG(scene)).match(/<(path|text) /g)).toEqual([
      "<path ",
      "<text ",
      "<path ",
    ]);
  });
});

describe("renderToSVG of an infinite canvas", () => {
  const infinite: Scene = {
    schema: 2,
    width: Number.POSITIVE_INFINITY,
    height: Number.POSITIVE_INFINITY,
    shapes: {},
  };
  const path = (id: string, d: string, style: Shape["style"], extra = {}): Shape =>
    ({ type: "path", id, z: "G", d, style, ...extra }) as Shape;

  it("with no shapes is 1 × 1 unit at the origin", () => {
    expect(renderToSVG(infinite)).toBe(
      '<svg width="1" height="1" viewBox="0 0 1 1" xmlns="http://www.w3.org/2000/svg"/>',
    );
  });

  it("rounds the box out to whole units", () => {
    const svg = renderToSVG({
      ...infinite,
      shapes: { a: path("a", "M0.3 0.3H10.2V10.6H0.3Z", { fillStyle: "#000" }) },
    });
    expect(svg).toContain('width="43" height="43" viewBox="-16 -16 43 43"');
  });

  it("is the box around what is drawn, line width included, with 16 units on each side, negative coordinates too", () => {
    const svg = renderToSVG({
      ...infinite,
      background: "#fff",
      shapes: {
        a: path("a", "M-100 -50L-20 -10", {
          strokeStyle: "#000",
          lineWidth: 4,
          lineCap: "butt",
          lineJoin: "round",
        }),
        b: path("b", "M0 0H30V40H0Z", { fillStyle: "#f00" }),
      },
    });
    // a: x -100..-20 and y -50..-10, and half the line width (2) on each side; b: 0..30 × 0..40.
    // Together x -102..30 and y -52..40, then 16 on each side
    expect(svg).toMatch(/^<svg width="164" height="124" viewBox="-118 -68 164 124"/);
    expect(svg).toContain('<rect x="-118" y="-68" width="164" height="124" fill="#fff"/>');
  });

  it("leaves out hidden shapes and shapes that draw nothing, and moves with the transform", () => {
    const svg = renderToSVG({
      ...infinite,
      shapes: {
        a: path("a", "M0 0H10V10H0Z", { fillStyle: "#000" }, { transform: [1, 0, 0, 1, 100, 200] }),
        b: path("b", "M-500 -500H-400V-400Z", { fillStyle: "#000" }, { hidden: true }),
        c: path("c", "M900 900H1000V1000Z", {}),
      },
    });
    expect(svg).toContain('viewBox="84 184 42 42"');
  });
});

describe("renderToSVG of an image", () => {
  const base: Scene = { schema: 2, width: 100, height: 100, shapes: {} };
  const src = "data:image/png;base64,AAAA";
  const imageScene = (shape: Partial<Shape> = {}, image: object = {}): Scene => ({
    ...base,
    shapes: {
      i: {
        type: "path",
        id: "i",
        z: "V",
        d: "M0 0H40V30H0Z",
        style: {},
        image: { src, width: 40, height: 30, ...image },
        ...shape,
      } as Shape,
    },
  });
  const body = (svg: string) => svg.replace(/^<svg [^>]*>|<\/svg>$/g, "");

  it("is an <image> with the data: URL, as large as its box, stretched to it", () => {
    expect(body(renderToSVG(imageScene()))).toBe(
      `<image href="${src}" x="0" y="0" width="40" height="30" preserveAspectRatio="none"/>`,
    );
  });

  it("writes the transform and the opacity, and no outline or fill", () => {
    const svg = renderToSVG(
      imageScene({
        transform: [2, 0, 0, 2, 5, 6],
        style: { globalAlpha: 0.5, strokeStyle: "#f00", fillStyle: "#0f0", lineWidth: 4 },
      }),
    );
    expect(body(svg)).toBe(
      `<image transform="matrix(2 0 0 2 5 6)" href="${src}" x="0" y="0" width="40" height="30" preserveAspectRatio="none" opacity="0.5"/>`,
    );
  });

  it("writes nothing for a hidden image, and goes in the order of z with the other shapes", () => {
    expect(body(renderToSVG(imageScene({ hidden: true })))).toBe("");
    const scene = imageScene({ z: "M" });
    scene.shapes.a = { type: "path", id: "a", z: "A", d: "M1 1", style: { fillStyle: "#1" } };
    scene.shapes.b = { type: "path", id: "b", z: "Z", d: "M2 2", style: { fillStyle: "#2" } };
    expect(body(renderToSVG(scene)).match(/<(path|image) /g)).toEqual([
      "<path ",
      "<image ",
      "<path ",
    ]);
  });

  it("counts in the box of an infinite canvas, with its margin", () => {
    const scene: Scene = {
      ...imageScene({ transform: [1, 0, 0, 1, -100, 50] }),
      width: Number.POSITIVE_INFINITY,
      height: Number.POSITIVE_INFINITY,
    };
    expect(renderToSVG(scene)).toContain('viewBox="-116 34 72 62"');
  });
});

describe("the groups of renderToSVG", () => {
  const outline = (shapes: Record<string, string>, more: Record<string, Partial<Shape>> = {}) => {
    const entries = Object.entries(shapes).map(([id, path], i): [string, Shape] => [
      id,
      {
        type: "path",
        id,
        z: `a${i + 1}`,
        d: `M${i} 0`,
        style: { strokeStyle: "#000" },
        ...(path && { groups: path.split("/") }),
        ...more[id],
      } as Shape,
    ]);
    const svg = renderToSVG({
      schema: 2,
      width: 9,
      height: 9,
      shapes: Object.fromEntries(entries),
    });
    return svg.replace(/^<svg[^>]*>|<\/svg>$/g, "").replace(/<path d="M(\d)[^>]*>/g, "$1");
  };

  it("nests a <g> without attributes as the groups are", () => {
    expect(
      outline({ a: "body/eyeL", b: "body/eyeL", c: "body/eyeR", d: "body/eyeR", e: "body", f: "" }),
    ).toBe("<g><g>01</g><g>23</g>4</g>5");
  });

  it("writes a group that another shape lies between as several", () => {
    expect(outline({ a: "g", b: "", c: "g", d: "g" })).toBe("<g>0</g>1<g>23</g>");
  });

  it("keeps two groups with the same id in two places apart", () => {
    expect(outline({ a: "body/eye", b: "body/eye", c: "eye", d: "eye" })).toBe(
      "<g><g>01</g></g><g>23</g>",
    );
  });

  it("has no <g> for a group with one shape, and none for a hidden shape", () => {
    expect(outline({ a: "g", b: "", c: "h/i", d: "h" })).toBe("0" + "1" + "<g>23</g>");
    expect(outline({ a: "g", b: "", c: "g" }, { b: { hidden: true } })).toBe("<g>02</g>");
    expect(outline({ a: "g", b: "g" }, { a: { hidden: true }, b: { hidden: true } })).toBe("");
  });
});

describe("renderToSVG of effects", () => {
  const svgOf = (...shapes: object[]) =>
    renderToSVG({
      schema: 2,
      width: 100,
      height: 100,
      shapes: Object.fromEntries(
        shapes.map((shape, i) => {
          const id = `s${i}`;
          return [id, { type: "path", id, z: "G", d: "M0 0H10V10H0Z", style: {}, ...shape }];
        }),
      ) as Scene["shapes"],
    });
  const image = { src: "data:image/png;base64,AAAA", width: 10, height: 10 };

  it("writes no filter for a shape without effects, or whose effects change nothing", () => {
    const svg = svgOf(
      { style: { fillStyle: "#000", blur: 0, shadowBlur: 5, shadowOffsetX: 5 } },
      { style: { fillStyle: "#000", shadowColor: "#f00" } },
      { image: { ...image, grayscale: 0, sepia: 0, brightness: 1, contrast: 1 } },
    );
    expect(svg).not.toContain("filter");
    expect(svg).not.toContain("<g");
  });

  it("puts the filter around the shape, so that its transform does not turn the shadow", () => {
    const style = { fillStyle: "#000", shadowColor: 'r"<', shadowBlur: 4, shadowOffsetX: 3 };
    expect(svgOf({ style, transform: [2, 0, 0, 2, 0, 0] })).toContain(
      '<filter id="p2d-s0" filterUnits="userSpaceOnUse" x="-6" y="-6" width="35" height="32" color-interpolation-filters="sRGB">' +
        '<feOffset result="a"/><feGaussianBlur stdDeviation="2"/><feOffset dx="3" dy="0" result="b"/>' +
        '<feFlood flood-color="r&quot;&lt;"/><feComposite in2="b" operator="in" result="c"/><feComposite in="a" in2="c"/></filter>' +
        '<g filter="url(#p2d-s0)"><path d="M0 0H10V10H0Z" transform="matrix(2 0 0 2 0 0)" fill="#000" fill-rule="nonzero"/></g>',
    );
  });

  it("writes a sharp shadow without a blur, and a blur without a shadow", () => {
    const sharp = svgOf({ style: { fillStyle: "#000", shadowColor: "#f00", shadowOffsetY: 2 } });
    expect(sharp).not.toContain("feGaussianBlur");
    const blurred = svgOf({ style: { fillStyle: "#000", blur: 3 } });
    expect(blurred).toContain('"><feGaussianBlur stdDeviation="3"/></filter>');
  });

  it("gives each shape its own filter", () => {
    const style = { fillStyle: "#000", blur: 3 };
    const svg = svgOf({ style }, { style }, { style: { fillStyle: "#000" } });
    expect(svg.match(/<filter id="[^"]*"/g)).toEqual([
      '<filter id="p2d-s0"',
      '<filter id="p2d-s1"',
    ]);
    expect(svg.match(/url\([^)]*\)/g)).toEqual(["url(#p2d-s0)", "url(#p2d-s1)"]);
  });

  it("writes a matrix for each color adjustment of an image, whatever the precision", () => {
    const svg = renderToSVG(
      {
        schema: 2,
        width: 9,
        height: 9,
        shapes: {
          a: {
            type: "path",
            id: "a",
            z: "G",
            d: "M0 0H10V10H0Z",
            style: {},
            image: { ...image, brightness: 1.25, contrast: 0.5 },
          },
        },
      },
      { precision: 0 },
    );
    expect(svg.match(/<feColorMatrix[^>]*>/g)).toEqual([
      '<feColorMatrix values="1.25 0 0 0 0 0 1.25 0 0 0 0 0 1.25 0 0 0 0 0 1 0"/>',
      '<feColorMatrix values="0.5 0 0 0 0.25 0 0.5 0 0 0.25 0 0 0.5 0 0.25 0 0 0 1 0"/>',
    ]);
  });
});

describe("renderToSVG of values that try to add markup", () => {
  const STYLE = {
    fillStyle: "#f00",
    fillRule: "evenodd",
    strokeStyle: "#00f",
    lineCap: "round",
    lineJoin: "round",
    shadowColor: "#0f0",
    shadowOffsetX: 3,
    blur: 2,
  };
  const TEXT = { value: "a", size: 10, family: "serif" };
  const IMAGE = { src: "data:image/png;base64,AAAA", width: 10, height: 10 };
  const svgOf = (shape: object, background = "#fff", id = "a") => {
    const whole = { type: "path", z: "G", d: "M0 0H9V9Z", style: STYLE, ...shape, id };
    const shapes = { [id]: whole } as unknown as Scene["shapes"];
    return renderToSVG({ schema: 2, width: 9, height: 9, background, shapes }, { theme: "auto" });
  };
  const places: Record<string, (value: string) => string> = {
    fillStyle: (fillStyle) => svgOf({ style: { ...STYLE, fillStyle } }),
    strokeStyle: (strokeStyle) => svgOf({ style: { ...STYLE, strokeStyle } }),
    shadowColor: (shadowColor) => svgOf({ style: { ...STYLE, shadowColor } }),
    "text.value": (value) => svgOf({ text: { ...TEXT, value } }),
    background: (background) => svgOf({}, background),
  };

  it.each(Object.keys(places))("adds no markup from %s", (place) => {
    const svgWith = places[place] as (value: string) => string;
    const harmless = outlineOf(svgWith("harmless"));
    for (const attack of ATTACKS) expect(outlineOf(svgWith(attack)), attack).toBe(harmless);
  });

  const refused: Record<string, (value: string) => object> = {
    fillRule: (fillRule) => ({ style: { ...STYLE, fillRule } }),
    lineCap: (lineCap) => ({ style: { ...STYLE, lineCap } }),
    lineJoin: (lineJoin) => ({ style: { ...STYLE, lineJoin } }),
    "text.family": (family) => ({ text: { ...TEXT, family } }),
    "image.src": (src) => ({ image: { ...IMAGE, src } }),
    "image.src after its type": (rest) => ({ image: { ...IMAGE, src: IMAGE.src + rest } }),
  };

  it.each(Object.keys(refused))("cannot have one in %s, as no drawing has it", (place) => {
    const shapeWith = refused[place] as (value: string) => object;
    for (const attack of ATTACKS) expect(() => svgOf(shapeWith(attack))).toThrow(validationError());
  });

  it("cannot have one in an id, as no drawing has it", () => {
    for (const id of ATTACKS) expect(() => svgOf({}, "#fff", id)).toThrow(validationError());
  });

  it("writes an id that is allowed as it is", () => {
    const svg = svgOf({}, "#fff", "Az09_-");
    expect(linksOf(svg)).toEqual({ ids: ["p2d-Az09_-"], links: ["p2d-Az09_-"] });
  });
});

const luminance = (hex: string): number => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [dark = 0, light = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};

/** The color that an export for `theme` has in the place of `css` */
function colorIn(theme: "light" | "dark", css: string, isBackground = false): string {
  const background = isBackground ? css : theme === "dark" ? "#fff" : "#000";
  const style = { fillStyle: isBackground ? "#000" : css };
  const shape: Shape = { type: "path", id: "a", z: "V", d: "M0 0H9V9Z", style };
  const svg = renderToSVG(
    { schema: 2, width: 9, height: 9, background, shapes: { a: shape } },
    { theme },
  );
  const element = isBackground ? "rect" : "path";
  return new RegExp(`<${element} [^>]*fill="([^"]*)"`).exec(svg)?.[1] ?? "";
}

describe("a color for the other theme", () => {
  const paper = colorIn("dark", "#fff", true);

  it("turns black, white and the grays around", () => {
    expect(paper).toBe("#171717");
    expect(colorIn("dark", "#000")).toBe("#ffffff");
    expect(colorIn("light", "#fff")).toBe("#000000");
    expect(contrast(colorIn("dark", "#1f2328"), paper)).toBeGreaterThan(12);
    expect(contrast(colorIn("dark", "#868e96"), paper)).toBeGreaterThan(3);
  });

  it("gives a gray back when it is turned around twice", () => {
    for (const gray of ["#000000", "#333333", "#808080"]) {
      const there = colorIn("dark", gray);
      expect(contrast(colorIn("light", there), gray)).toBeCloseTo(1, 1);
    }
  });

  it("keeps a color that can be seen on the new background", () => {
    for (const color of ["#e03131", "#fab005", "#1c7ed6", "orange"]) {
      expect(colorIn("dark", color)).toBe(color);
    }
    expect(colorIn("light", "#1c7ed6")).toBe("#1c7ed6");
  });

  it("makes a color lighter, or darker, until it can be seen", () => {
    const lighter = colorIn("dark", "navy");
    expect(contrast(lighter, paper)).toBeGreaterThanOrEqual(2.9);
    expect(contrast(lighter, paper)).toBeLessThan(4);
    expect(contrast(colorIn("light", "#ffd43b"), "#ffffff")).toBeGreaterThanOrEqual(2.9);
  });

  it("turns a colored background around, which keeps a tint", () => {
    const [r = 0, , b = 0] = [1, 3, 5].map((at) =>
      Number.parseInt(colorIn("dark", "#fff3bf", true).slice(at, at + 2), 16),
    );
    expect(r).toBeGreaterThan(b);
    expect(r).toBeLessThan(90);
  });

  it("reads every form of a hex color and of rgb(), and keeps how transparent it is", () => {
    expect(colorIn("dark", "#0008")).toBe("rgba(255,255,255,0.533)");
    expect(colorIn("dark", "#00000080")).toBe("rgba(255,255,255,0.502)");
    expect(colorIn("dark", "rgba(0, 0, 0, 0.5)")).toBe("rgba(255,255,255,0.5)");
    expect(colorIn("dark", "rgb(0 0 0 / 50%)")).toBe("rgba(255,255,255,50%)");
    expect(colorIn("dark", " RGB(0,0,0) ")).toBe("#ffffff");
  });

  it("leaves a color it cannot read as it is", () => {
    for (const css of [
      "none",
      "transparent",
      "#12",
      "#12345",
      "hsl(0 0% 0%)",
      "toString",
      "rgb(1)",
      "",
    ]) {
      expect(colorIn("dark", css)).toBe(css);
    }
  });
});
