import { describe, expect, it } from "vitest";
import sample from "../../testing/fixtures/drawing-schema-1.json" with { type: "json" };
import { sampleScene } from "../../testing/scene.ts";
import { renderToSVG } from "./render-svg.ts";

type Scene = Parameters<typeof renderToSVG>[0];
type Shape = Scene["shapes"][string];

describe("renderToSVG", () => {
  const base: Scene = { schema: 1, width: 10, height: 20, shapes: {} };
  const one = (shape: Partial<Shape> & { d?: string }): Scene => ({
    ...base,
    shapes: { a: { type: "path", id: "a", z: "G", d: "M0 0L1 1", style: {}, ...shape } as Shape },
  });

  it("builds a string without a DOM (empty scene)", () => {
    expect(renderToSVG(base)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="20" viewBox="0 0 10 20"></svg>',
    );
  });

  it("escapes attribute values (d, colors, background)", () => {
    const svg = renderToSVG({
      ...one({ d: 'M0 0"><script>alert(1)</script>&', style: { fillStyle: `red" onload="x'` } }),
      background: '"><x/>',
    });
    expect(svg).not.toContain("<script");
    expect(svg).not.toContain('onload="x');
    expect(svg).toContain("&#34;&#62;&#60;x/&#62;");
    expect(svg).toContain("&#38;");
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

  it("rejects non-finite numbers and an invalid precision", () => {
    expect(() => renderToSVG({ ...base, width: Number.NaN })).toThrow(RangeError);
    expect(() => renderToSVG(base, { precision: 21 })).toThrow(RangeError);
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
      '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1" viewBox="0 0 1 1"></svg>',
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
    expect(svg).toMatch(
      /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="164" height="124" viewBox="-118 -68 164 124">/,
    );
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
