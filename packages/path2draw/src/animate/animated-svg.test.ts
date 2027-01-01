import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
import { fakeStore } from "../../testing/fake-store.ts";
import { ATTACKS, linksOf, outlineOf } from "../../testing/markup.ts";
// colocation-ignore: a drawing to export
import { attachDrawingToStore, draw } from "../pointer/attach.ts";
import { toAnimatedSVG } from "./animated-svg.ts";
// colocation-ignore: how the keySplines go
import { type Curve, ease, LINEAR } from "./easing.ts";
// colocation-ignore: the SVG has to move as the canvas does, which is drawn from these poses
import { movingOf, poseAt } from "./motion.ts";

type Drawing = ReturnType<typeof draw>;
type Motion = NonNullable<Drawing["shapes"][number]["motion"]>;

afterEach(() => vi.unstubAllGlobals());

const BOX = {
  id: "a",
  d: "M0 0H40V20H0Z",
  transform: [1, 0, 0, 1, 100, 50],
  style: { fillStyle: "#f00" },
} as const;

function drawingWith(motion?: Motion, rest: object = {}, options: object = {}): Drawing {
  const drawing = draw(fakeCanvas(), { width: 800, height: 600, ...options });
  drawing.update([{ ...BOX, ...rest, ...(motion && { motion }) }]);
  return drawing;
}

const attributesOf = (tag: string): Record<string, string> =>
  Object.fromEntries(
    [...tag.matchAll(/ (\w+)="([^"]*)"/g)].map(([, name, value]) => [name, value]),
  );

/** The numbers that an `<animate>` or `<animateTransform>` gives, `undefined` before it begins. */
function valueAt(tag: string, seconds: number): number[] | undefined {
  const { values = "", keyTimes = "", keySplines, begin = "0s", ...rest } = attributesOf(tag);
  const rounds = (seconds - Number.parseFloat(begin)) / Number.parseFloat(rest.dur ?? "");
  if (rounds < 0) return undefined;
  expect(rest.repeatCount === "indefinite" || rest.fill === "freeze").toBe(true);
  const progress = rest.repeatCount ? rounds % 1 : Math.min(rounds, 1);
  const stops = values.split(";").map((value) => value.split(" ").map(Number));
  const times = keyTimes.split(";").map(Number);
  expect(times).toHaveLength(stops.length);
  const curves = keySplines?.split(";").map((spline) => spline.split(" ").map(Number));
  if (curves) expect(curves).toHaveLength(stops.length - 1);
  const found = times.findIndex((time) => time > progress);
  const next = found < 0 ? times.length - 1 : found;
  const [from, to] = [times[next - 1] as number, times[next] as number];
  const curve = (curves?.[next - 1] ?? LINEAR) as unknown as Curve;
  const share = ease(curve, (progress - from) / (to - from));
  return stops[next - 1]?.map((start, i) => start + ((stops[next]?.[i] as number) - start) * share);
}

function shownByTheSVG(svg: string, seconds: number, point: readonly [number, number]) {
  const [set] = svg.match(/<set [^>]*>/) ?? [];
  let opacity = set ? Number(attributesOf(set).to) : 1;
  let [x, y] = point;
  const tags = svg.match(/<animate[^>]*>/g) ?? [];
  // The last transform is the innermost
  for (const tag of tags.reverse()) {
    const value = valueAt(tag, seconds);
    if (!value) continue;
    const [first = 0, second = 0, third = 0] = value;
    const { type } = attributesOf(tag);
    if (!type) opacity = first;
    else if (type === "translate") [x, y] = [x + first, y + second];
    else if (type === "scale") [x, y] = [x * first, y * first];
    else {
      const angle = (first * Math.PI) / 180;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const [fromX, fromY] = [x - second, y - third];
      [x, y] = [second + fromX * cos - fromY * sin, third + fromX * sin + fromY * cos];
    }
  }
  return { point: [x, y], opacity };
}

describe("toAnimatedSVG", () => {
  const kinds = [
    { type: "move", x: 30, y: -12.5 },
    { type: "rotate", turns: -0.75 },
    { type: "scale", scale: 1.3 },
    { type: "fade", to: "in" },
    { type: "fade", to: "out" },
    { type: "fade", to: "in-out", stay: 0.5 },
    { type: "blink" },
    { type: "move", x: 30, y: -12.5, easing: "ease-in" },
    { type: "scale", scale: 1.3, easing: "linear" },
    { type: "blink", easing: "ease-out" },
  ] as const;
  const cases = kinds.flatMap((kind) =>
    (["once", "loop", "alternate"] as const).map((repeat) => ({ ...kind, repeat })),
  );

  it.each(cases)("writes animations that match the canvas: $type $to $repeat", (kind) => {
    const motion: Motion = { ...kind, duration: 0.8, delay: 0.3 };
    const drawing = drawingWith(motion);
    const svg = toAnimatedSVG(drawing);
    const moving = movingOf({
      ...BOX,
      type: "path",
      z: "V",
      transform: [...BOX.transform],
      motion,
    });
    if (!moving) throw new Error("the shape does not move");
    const corner = [140, 70] as const;
    for (const seconds of [0, 0.3, 0.4, 0.7, 1, 1.3, 1.75, 2.2]) {
      const { matrix, opacity } = poseAt(moving, seconds);
      const [a, b, c, d, e, f] = matrix;
      const [x, y] = [a * corner[0] + c * corner[1] + e, b * corner[0] + d * corner[1] + f];
      const shown = shownByTheSVG(svg, seconds, corner);
      expect(shown.opacity, `${seconds} s`).toBeCloseTo(opacity, 5);
      expect(shown.point[0], `${seconds} s`).toBeCloseTo(x, 4);
      expect(shown.point[1], `${seconds} s`).toBeCloseTo(y, 4);
    }
    drawing.destroy();
  });

  it("is toSVG when nothing moves", () => {
    for (const drawing of [
      drawingWith(),
      drawingWith({ type: "blink", duration: 1 }, { hidden: true }),
      drawingWith({ type: "blink", duration: 1 }, { style: { fillStyle: undefined } }),
    ]) {
      expect(toAnimatedSVG(drawing)).toBe(drawing.toSVG());
      drawing.destroy();
    }
  });

  it("is toSVG with a <style> and a <g> around what moves", () => {
    const drawing = drawingWith({ type: "blink", duration: 1 });
    drawing.update([{ id: "still", d: "M0 0H9V9Z", style: { fillStyle: "#00f" } }]);
    const svg = toAnimatedSVG(drawing);
    expect(svg.match(/<g /g)).toHaveLength(1);
    const still = svg
      .replace(/<style>.*<\/style>/, "")
      .replace(/<g class="p2d-moving"><animate [^>]*\/>(.*?)<\/g>/, "$1");
    expect(still).toBe(drawing.toSVG());
    drawing.destroy();
  });

  it("stands still for a person who asked for less motion", () => {
    const svg = toAnimatedSVG(drawingWith({ type: "blink", duration: 1 }));
    expect(svg).toMatch(
      /<style>@media \(prefers-reduced-motion:reduce\)\{\.p2d-moving\{transform:scale\(1\)!important;opacity:1!important;stroke-dashoffset:0!important\}\}<\/style>/,
    );
    expect(svg).toMatch(/<g class="p2d-moving"><animate /);
  });

  it("moves a shape inside its shadow, which does not turn, and makes room for all of it", () => {
    const style = { fillStyle: "#f00", shadowColor: "#000", shadowOffsetX: 5 };
    const svg = toAnimatedSVG(drawingWith({ type: "move", x: 300, y: 0, duration: 1 }, { style }));
    expect(svg).toMatch(/<filter id="p2d-a"[^>]* x="100" y="50" width="345" height="20"/);
    expect(svg).toMatch(
      /<g filter="url\(#p2d-a\)"><g class="p2d-moving"><animateTransform [^>]*\/><path [^>]*\/><\/g>/,
    );
  });

  it("fades a shape together with its shadow", () => {
    const style = { fillStyle: "#f00", shadowColor: "#000", shadowOffsetX: 5 };
    const svg = toAnimatedSVG(drawingWith({ type: "fade", to: "in", duration: 1 }, { style }));
    expect(svg).toMatch(
      /<g class="p2d-moving"><animate [^>]*\/><filter .*<g filter="url\(#p2d-a\)"><path /,
    );
  });

  it("keeps the size of the sheet, and on an infinite canvas shows the whole way", () => {
    const motion: Motion = { type: "move", x: 300, y: 0, duration: 1 };
    const sizeOf = (svg: string) => /viewBox="([^"]*)"/.exec(svg)?.[1];
    expect(sizeOf(toAnimatedSVG(drawingWith(motion)))).toBe("0 0 800 600");
    const infinite = drawingWith(
      motion,
      {},
      { width: undefined, height: undefined, infinite: true },
    );
    expect(sizeOf(infinite.toSVG())).toBe("84 34 72 52");
    expect(sizeOf(toAnimatedSVG(infinite))).toBe("84 34 372 52");
  });

  describe("of a shape that turns into another", () => {
    const morph: Motion = { type: "morph", d: "M0 0L40 10L0 20Z", duration: 2 };
    const animationIn = (svg: string) =>
      attributesOf(/<animate [^>]*attributeName="d"[^>]*>/.exec(svg)?.[0] ?? "");

    it("animates the path from one form to the other, built alike", () => {
      const { values = "", dur, fill, begin } = animationIn(toAnimatedSVG(drawingWith(morph)));
      const forms = values.split(";");
      expect(forms).toHaveLength(2);
      expect(forms[0]?.replace(/[^MCZ]/g, "")).toBe(forms[1]?.replace(/[^MCZ]/g, ""));
      expect({ dur, fill, begin }).toEqual({ dur: "2s", fill: "freeze", begin: undefined });
      const late = toAnimatedSVG(drawingWith({ ...morph, delay: 1, repeat: "alternate" }));
      expect(late).not.toContain("<set");
      const back = animationIn(late);
      expect(back).toMatchObject({ dur: "4s", begin: "1s", repeatCount: "indefinite" });
      expect(back.values).toBe([...forms, forms[0]].join(";"));
    });

    it("comes from the other form with to, which it has during its delay", () => {
      const away = animationIn(toAnimatedSVG(drawingWith(morph))).values?.split(";");
      const late = toAnimatedSVG(drawingWith({ ...morph, to: "in", delay: 1 }));
      expect(animationIn(late).values).toBe([...(away ?? [])].reverse().join(";"));
      expect(late).toContain(`<set attributeName="d" to="${away?.[1]}"/><animate `);
      expect(toAnimatedSVG(drawingWith({ ...morph, to: "in" }))).not.toContain("<set");
      const back = animationIn(toAnimatedSVG(drawingWith({ ...morph, to: "in-out", stay: 1 })));
      expect(back).toMatchObject({ dur: "5s", keyTimes: "0;0.4;0.6;1" });
    });

    it("has the shape at rest hidden beside it, which takes its place for less motion", () => {
      const drawing = drawingWith(morph);
      const svg = toAnimatedSVG(drawing);
      const [moving, atRest] = svg.match(/<path [^>]*?(?:\/>|>.*?<\/path>)/g) as [string, string];
      expect(moving).toMatch(/^<path [^>]*class="p2d-morphing"[^>]*><animate [^>]*\/><\/path>$/);
      const shown = atRest.replace(/ class="p2d-at-rest"| display="none"/g, "");
      expect(atRest.length).toBeGreaterThan(shown.length);
      // WebKit draws a broken path over a `d` of another build
      const { values } = animationIn(svg);
      expect(/ d="([^"]*)"/.exec(moving)?.[1]).toBe(values?.split(";")[0]);
      expect(drawing.toSVG()).toContain(shown);
      expect(svg).toContain(
        ".p2d-morphing{display:none!important}.p2d-at-rest{display:inline!important}",
      );
      expect(toAnimatedSVG(drawingWith({ type: "blink", duration: 1 }))).not.toContain("at-rest");
    });

    describe("as the group of two shapes", () => {
      const style = { strokeStyle: "#0000ff80", lineWidth: 6 };
      const { d, ...turns } = morph;
      const pairWith = (upper: object, more: object = {}, lower: object = {}) => {
        const drawing = drawingWith(undefined, { ...lower, groups: ["g"] });
        drawing.update([
          { id: "b", d, transform: BOX.transform, style: upper, groups: ["g"] },
          { id: "g", motion: { ...turns, ...more } },
        ]);
        return drawing;
      };
      const looks = (upper: object, more?: object, options: object = {}, lower?: object) => {
        const svg = toAnimatedSVG(pairWith(upper, more, lower), options);
        const paths = svg.match(/<path [^>]*p2d-morphing.*?<\/path>/g) ?? [];
        return paths.map((path) => ({
          path: path.slice(0, path.indexOf(">")),
          values: Object.fromEntries(
            [...path.matchAll(/<animate attributeName="(?!d")([^"]+)" values="([^"]*)"/g)].map(
              ([, name, values]) => [name, values],
            ),
          ),
          sets: [...path.matchAll(/<set attributeName="(?!d")([^"]+)" to="([^"]*)"/g)].map(
            (set) => [...set.slice(1)],
          ),
        }));
      };

      it("animates what differs: a fill goes, and a line grows", () => {
        const [only, more] = looks(style);
        expect(more).toBeUndefined();
        expect(only?.values).toEqual({ "fill-opacity": "1;0", "stroke-width": "0;6" });
        expect(only?.path).toContain('stroke="rgb(0,0,255)" stroke-width="0"');
        expect(only?.path).toContain('stroke-miterlimit="10"');
        expect(only?.path).toContain('stroke-opacity="0.502"');
      });

      it("has the look of the other form during its delay with to", () => {
        const [only] = looks(style, { to: "in", delay: 1 });
        expect(only?.sets).toEqual([
          ["fill-opacity", "0"],
          ["stroke-width", "6"],
        ]);
      });

      it("moves as the morph of a shape alone, in the units of the lower shape", () => {
        const alone = animationIn(toAnimatedSVG(drawingWith(morph)));
        expect(animationIn(toAnimatedSVG(pairWith(BOX.style)))).toEqual(alone);
        const drawing = pairWith({ strokeStyle: "#00f", lineWidth: 2 });
        drawing.update([{ id: "b", d: "M0 0L10 2.5L0 5Z", transform: [4, 0, 0, 4, 100, 50] }]);
        const svg = toAnimatedSVG(drawing);
        expect(animationIn(svg)).toEqual(alone);
        expect(svg).toContain('attributeName="stroke-width" values="0;8"');
      });

      it("is drawn as the lower shape at rest, and as both without the motion", () => {
        const drawing = pairWith(style);
        const pathsIn = () => drawing.toSVG().match(/<path /g)?.length;
        expect(pathsIn()).toBe(1);
        expect(drawing.toSVG()).toContain('fill="#f00"');
        drawing.update([{ id: "g", motion: null }]);
        expect(pathsIn()).toBe(2);
      });

      it("keeps the motion of a group around it", () => {
        const drawing = pairWith(style);
        drawing.update(["a", "b"].map((id) => ({ id, groups: ["o", "g"] })));
        drawing.update([{ id: "o", motion: { type: "move", x: 9, y: 0, duration: 5 } }]);
        expect(toAnimatedSVG(drawing)).toMatch(
          /<g class="p2d-moving"[^>]*><animateTransform [^>]*\/><path [^>]*p2d-morphing/,
        );
      });

      it("has the colors of both themes, one path for each", () => {
        const white = { fillStyle: "#fff" };
        const rest = { style: { fillStyle: "#000" } };
        const light = { fill: "rgb(0,0,0);rgb(255,255,255)" };
        const [dark] = looks(white, {}, { theme: "dark" }, rest);
        expect(dark?.values.fill).not.toBe(light.fill);
        const both = looks(white, {}, { theme: "auto" }, rest);
        expect(both.map(({ values }) => values)).toEqual([light, dark?.values]);
        expect(both.map(({ path }) => path.includes('display="none"'))).toEqual([false, true]);
        expect(toAnimatedSVG(pairWith(white, {}, rest), { theme: "auto" })).toContain(
          ".p2d-only-light{display:none}.p2d-only-dark{display:inline}",
        );
      });
    });

    it("has room for both forms on an infinite canvas, and in the filter of a shadow", () => {
      const style = { fillStyle: "#f00", shadowColor: "#000", shadowOffsetX: 5 };
      const motion: Motion = { ...morph, d: "M0 0L340 10L0 20Z" };
      const svg = toAnimatedSVG(
        drawingWith(motion, { style }, { width: undefined, height: undefined, infinite: true }),
      );
      expect(/viewBox="([^"]*)"/.exec(svg)?.[1]).toBe("84 34 377 52");
      expect(svg).toMatch(/<filter id="p2d-a"[^>]* x="100" y="50" width="345" height="20"/);
    });

    it("starts again with loop, and moves with its group", () => {
      const drawing = drawingWith(morph, { groups: ["g"] });
      drawing.update([{ id: "g", motion: { type: "move", x: 9, y: 0, duration: 5 } }]);
      const svg = toAnimatedSVG(drawing, { loop: true });
      expect(animationIn(svg)).toMatchObject({ dur: "5s", repeatCount: "indefinite" });
      expect(svg).toMatch(/<g class="p2d-moving"[^>]*><animateTransform [^>]*\/><path /);
    });

    it("stays as it is while the pen of its group draws it", () => {
      const drawing = drawingWith(morph, { groups: ["g"] });
      drawing.update([{ id: "g", motion: { type: "draw", duration: 1 } }]);
      expect(toAnimatedSVG(drawing)).not.toMatch(/attributeName="d"|at-rest/);
    });
  });

  describe("of a group that moves", () => {
    const spin = { type: "rotate", turns: 1, duration: 1 } as const;
    const fade: Motion = { type: "fade", to: "in", duration: 1 };
    const SHADOW = { fillStyle: "#f00", shadowColor: "#000", shadowOffsetX: 5 };

    function groupsWith(
      motions: Readonly<Record<string, Motion>>,
      shapes: Readonly<Record<string, object>>,
      options: object = {},
    ): Drawing {
      const drawing = draw(fakeCanvas(), { width: 800, height: 600, ...options });
      drawing.update(Object.entries(shapes).map(([id, rest]) => ({ ...BOX, ...rest, id })));
      drawing.update(Object.entries(motions).map(([id, motion]) => ({ id, motion })));
      return drawing;
    }
    const outline = (svg: string) =>
      svg
        .replace(/<style>.*<\/style>|<filter .*?<\/filter>/g, "")
        .replace(/ class="p2d-moving"><animate(?:Transform)? ([^>]*)\/>/g, (_, all: string) => {
          return ` ${attributesOf(` ${all}`).dur}>`;
        })
        .replace(/ filter="[^"]*"/g, " filter")
        .replace(/<path [^>]*>/g, "*")
        .replace(/^<svg[^>]*>|<\/svg>$/g, "");

    it("animates the <g> of the group, also when it has one shape", () => {
      const g = { groups: ["g"] };
      const drawing = groupsWith({ g: spin }, { a: g, b: g });
      expect(outline(toAnimatedSVG(drawing))).toBe("<g 1s>**</g>");
      drawing.remove(["b"]);
      expect(outline(toAnimatedSVG(drawing))).toBe("<g 1s>*</g>");
    });

    it("animates every <g> of a group that another shape lies between", () => {
      const g = { groups: ["g"] };
      const svg = toAnimatedSVG(groupsWith({ g: fade }, { a: g, between: {}, b: g, c: g }));
      expect(outline(svg)).toBe("<g 1s>*</g>*<g 1s>**</g>");
    });

    it("turns the shapes one by one inside their filters when one has a shadow", () => {
      const g = { groups: ["g"] };
      const drawing = groupsWith({ g: spin }, { a: { ...g, style: SHADOW }, b: g });
      expect(outline(toAnimatedSVG(drawing))).toBe("<g><g filter><g 1s>*</g></g><g 1s>*</g></g>");
    });

    it("keeps the order of the motions when the shadow is only in the outer group", () => {
      const inner = { groups: ["g", "h"] };
      const drawing = groupsWith(
        { g: spin, h: { ...spin, duration: 2 }, b: { ...spin, duration: 3 } },
        { a: inner, b: inner, c: { groups: ["g"], style: SHADOW } },
      );
      expect(outline(toAnimatedSVG(drawing))).toBe(
        "<g><g><g 1s><g 2s>*</g></g>" +
          "<g 1s><g 2s><g 3s>*</g></g></g></g>" +
          "<g filter><g 1s>*</g></g></g>",
      );
    });

    it("fades on the <g>, around the shadows", () => {
      const g = { groups: ["g"], style: SHADOW };
      const drawing = groupsWith({ g: fade }, { a: g, b: g });
      expect(outline(toAnimatedSVG(drawing))).toBe("<g 1s><g filter>*</g><g filter>*</g></g>");
    });

    it("makes room for the whole way, in the filters and on an infinite canvas", () => {
      const g = { groups: ["g"] };
      const slide: Motion = { type: "move", x: 300, y: 0, duration: 1 };
      const infinite = { width: undefined, height: undefined, infinite: true };
      const viewBox = (svg: string) => /viewBox="([^"]*)"/.exec(svg)?.[1];
      const plain = groupsWith({ g: slide }, { a: g, b: g }, infinite);
      expect(viewBox(plain.toSVG())).toBe("84 34 72 52");
      expect(viewBox(toAnimatedSVG(plain))).toBe("84 34 372 52");
      const svg = toAnimatedSVG(groupsWith({ g: slide }, { a: { ...g, style: SHADOW }, b: g }));
      expect(svg).toMatch(/<filter id="p2d-a"[^>]* x="100" y="50" width="345" height="20"/);
    });

    it("is not in toSVG", () => {
      const g = { groups: ["g"] };
      const drawing = groupsWith({ g: spin }, { a: g, b: g });
      const moving = drawing.toSVG();
      drawing.update([{ id: "g", motion: null }]);
      expect(moving).toBe(drawing.toSVG());
      expect(toAnimatedSVG(drawing)).toBe(moving);
    });
  });

  describe("with options", () => {
    const fade: Motion = { type: "fade", to: "in", duration: 2, delay: 0.5 };
    const spin: Motion = { type: "rotate", turns: 1, duration: 1, repeat: "loop" };

    it("starts everything again with loop, when the last motion that plays once has ended", () => {
      const drawing = drawingWith(fade);
      drawing.update([{ ...BOX, id: "b", motion: spin }]);
      const svg = toAnimatedSVG(drawing, { loop: true });
      const animations = (svg.match(/<animate[^>]*>/g) ?? []).map(attributesOf);
      const cycle = { dur: "2.5s", repeatCount: "indefinite", calcMode: "spline" };
      expect(animations).toEqual([
        {
          ...cycle,
          attributeName: "opacity",
          values: "0;0;1",
          keyTimes: "0;0.2;1",
          keySplines: "0 0 1 1;0.42 0 0.58 1",
        },
        expect.objectContaining({ ...cycle, type: "rotate" }),
      ]);
      expect(svg).not.toContain("<set");
      expect(toAnimatedSVG(drawing, { loop: false })).toBe(toAnimatedSVG(drawing));
      drawing.destroy();
    });

    it("draws again and again with loop", () => {
      const drawing = drawingWith({ type: "draw", duration: 2 });
      const svg = toAnimatedSVG(drawing, { loop: true });
      expect(svg).toMatch(
        /<animate attributeName="stroke-dashoffset" [^>]* dur="2s" repeatCount="indefinite"\/>/,
      );
      drawing.destroy();
    });

    it("is the same with loop when every motion goes on by itself", () => {
      const drawing = drawingWith(spin);
      expect(toAnimatedSVG(drawing, { loop: true })).toBe(toAnimatedSVG(drawing));
      drawing.destroy();
    });

    it("changes the colors of the shapes, not those of the masks a pen draws with", () => {
      const style = { strokeStyle: "#fff", lineWidth: 2 };
      const drawing = drawingWith({ type: "draw", duration: 1 }, { style }, { background: "#000" });
      const svg = toAnimatedSVG(drawing, { theme: "light", precision: 2 });
      expect(svg).toMatch(/<mask [^>]*><g fill="none" stroke="#fff">/);
      expect(svg).toMatch(/<path [^>]* stroke="#000000" /);
      expect(toAnimatedSVG(drawing, { theme: "auto" }).match(/<style>/g)).toHaveLength(1);
      drawing.destroy();
    });

    it("takes the options of toSVG also when nothing moves", () => {
      const drawing = drawingWith(undefined, {}, { background: "#fff" });
      const options = { theme: "dark", background: false } as const;
      expect(toAnimatedSVG(drawing, options)).toBe(drawing.toSVG(options));
      drawing.destroy();
    });

    it("refuses a loop that is not true or false", () => {
      const drawing = drawingWith(fade);
      expect(() => toAnimatedSVG(drawing, { loop: 1 as never })).toThrow(TypeError);
      expect(() => toAnimatedSVG(drawing, { theme: "blue" as never })).toThrow(TypeError);
      drawing.destroy();
    });
  });

  it("throws a TypeError for a value that is not a drawing", () => {
    expect(() => toAnimatedSVG({} as Drawing)).toThrow(TypeError);
  });
});

describe("toAnimatedSVG of values that no check has stopped", () => {
  const STYLE = { ...BOX.style, strokeStyle: "#00f", shadowColor: "#0f0", shadowOffsetX: 3 };
  // A store of its own, because a drawing refuses these values
  const svgOf = (motion: object, shape: object = {}, loop = false) => {
    const whole = { type: "path", z: "V", ...BOX, style: STYLE, motion, ...shape };
    const store = fakeStore();
    const drawing = attachDrawingToStore(fakeCanvas(), store as never);
    store.apply({ op: "put", shape: whole as never });
    const svg = toAnimatedSVG(drawing, { loop });
    drawing.destroy();
    return svg;
  };
  const animationsOf = (svg: string) => svg.match(/<(?:style|set|animate).*?>[^<]*/g);
  const motions = [
    { type: "move", x: 9, y: 9, duration: 1 },
    { type: "fade", to: "in", duration: 1 },
    { type: "draw", duration: 1 },
  ];

  it.each(motions)(
    "adds no markup from an id, which no animation and no rule has: $type",
    (motion) => {
      for (const loop of [false, true]) {
        const harmless = svgOf(motion, {}, loop);
        for (const id of ATTACKS) {
          const svg = svgOf(motion, { id }, loop);
          expect(outlineOf(svg), id).toBe(outlineOf(harmless));
          expect(animationsOf(svg), id).toEqual(animationsOf(harmless));
          const { ids, links } = linksOf(svg);
          expect(links.sort(), id).toEqual(ids.sort());
          expect(links, id).toHaveLength(linksOf(harmless).links.length);
        }
      }
    },
  );

  it.each(["lineCap", "lineJoin"])("adds no markup from the %s of what the pen draws", (key) => {
    const svgWith = (value: string) =>
      svgOf({ type: "draw", duration: 1 }, { style: { ...STYLE, [key]: value } });
    for (const attack of ATTACKS) {
      expect(outlineOf(svgWith(attack)), attack).toBe(outlineOf(svgWith("round")));
    }
  });

  it("adds no markup from the id of a group", () => {
    const motion = { type: "move", x: 9, y: 9, duration: 1 };
    const filter = [{ type: "mosaic", duration: 2 }] as const;
    const svgWith = (id: string) =>
      svgOf(motion, {
        groups: [id],
        groupMotions: { [id]: motion },
        groupFilters: { [id]: filter },
      });
    for (const attack of ATTACKS) {
      const id = attack.replaceAll("/", "|");
      expect(outlineOf(svgWith(id)), id).toBe(outlineOf(svgWith("g")));
    }
  });
});

describe("toAnimatedSVG with filters", () => {
  const mosaic = { type: "mosaic", amount: 9, to: "in", duration: 2, delay: 1 } as const;
  const glitch = { type: "glitch", duration: 2, repeat: "loop" } as const;
  const putsOn = (svg: string) =>
    [...svg.matchAll(/<(?:set|animate) attributeName="filter"[^>]*>/g)].map(([tag]) =>
      attributesOf(tag),
    );
  const ofFilter = (filter: object, motion?: Motion, options = {}) =>
    putsOn(toAnimatedSVG(drawingWith(motion, { filter: [filter] }), options));
  const TURNS = "none;url(#p2d-glitch-a);none;url(#p2d-glitch-a);none";
  const always = { attributeName: "filter", calcMode: "discrete" };

  it("puts a mosaic on until its end, without an attribute that stays", () => {
    const svg = toAnimatedSVG(drawingWith(undefined, { filter: [mosaic] }));
    expect(putsOn(svg)).toEqual([{ ...always, values: "url(#p2d-mosaic-a)", dur: "3s" }]);
    expect(svg).toContain('<filter id="p2d-mosaic-a"');
    expect(svg).not.toContain(' filter="');
    expect(svg).toContain(".p2d-moving{filter:none!important}");
  });

  it("keeps on what ends with its whole amount", () => {
    const [on, stays, ...more] = ofFilter({ ...mosaic, to: "out" });
    expect(on).toMatchObject({ dur: "3s", values: "none;url(#p2d-mosaic-a)" });
    expect(stays).toEqual({ attributeName: "filter", to: "url(#p2d-mosaic-a)", begin: "3s" });
    expect(more).toEqual([]);
  });

  it("has room for the whole of a finer square in which the shape ends", () => {
    // Squares of 17, then of 9: those end at 18, 27 …
    const box = { d: "M0 0H17V11H0Z", filter: [{ ...mosaic, amount: 16 }] };
    const svg = toAnimatedSVG(drawingWith(undefined, box));
    expect(svg).toMatch(/<filter id="p2d-mosaic-a"[^>]* x="95" y="45" width="44" height="44"/);
  });

  it("takes the mosaic off until everything starts again with loop", () => {
    const motion = { type: "blink", duration: 6 } as const;
    expect(ofFilter(mosaic, motion, { loop: true })).toEqual([
      {
        ...always,
        values: "url(#p2d-mosaic-a);none",
        keyTimes: "0;0.5",
        dur: "6s",
        repeatCount: "indefinite",
      },
    ]);
  });

  it("repeats a glitch without an end, after its delay", () => {
    expect(ofFilter({ ...glitch, duration: 9, delay: 1 })).toEqual([
      expect.objectContaining({
        values: TURNS,
        begin: "1s",
        dur: "2s",
        repeatCount: "indefinite",
      }),
    ]);
    const calms = ofFilter({ ...glitch, to: "in", delay: 1.5 });
    expect(calms.map(({ begin, dur }) => [begin, dur])).toEqual([
      [undefined, "1.5s"],
      ["1.5s", "2s"],
    ]);
  });

  it("writes nothing for an amount of 0", () => {
    const svg = toAnimatedSVG(drawingWith(undefined, { filter: [{ ...mosaic, amount: 0 }] }));
    expect(svg).not.toContain("<filter");
  });

  it("puts the first filter inside the second, and a fade around both", () => {
    const fade = { type: "fade", to: "in", duration: 1 } as const;
    const svg = toAnimatedSVG(drawingWith(fade, { filter: [mosaic, glitch] }));
    const places = ['attributeName="opacity"', "#p2d-glitch-a)", "#p2d-mosaic-a)", "<path"];
    const found = places.map((place) => svg.indexOf(place));
    expect(found).toEqual([...found].sort((a, b) => a - b));
    expect(found).not.toContain(-1);
  });

  it("is not cut off on an infinite canvas where a glitch goes", () => {
    const filter = [{ ...glitch, amount: 40 }];
    const drawing = drawingWith(
      undefined,
      { filter },
      { width: undefined, height: undefined, infinite: true },
    );
    expect(toAnimatedSVG(drawing)).toContain('viewBox="34 34 172 52"');
  });

  it("puts the filter of a group around its shapes, which move inside it", () => {
    const drawing = drawingWith({ type: "blink", duration: 1 });
    drawing.update([{ ...BOX, id: "b" }]);
    const group = drawing.group(["a", "b"]) as string;
    const motion = { type: "rotate", turns: 1, duration: 1 } as const;
    drawing.update([{ id: group, motion, filter: [mosaic] }]);
    const svg = toAnimatedSVG(drawing);
    const id = `p2d-mosaic-group-${group}`;
    expect(svg.split(`<filter id="${id}"`)).toHaveLength(2);
    expect(putsOn(svg)).toEqual([{ ...always, values: `url(#${id})`, dur: "3s" }]);
    const inside = svg.slice(svg.indexOf('attributeName="filter"'));
    expect(inside.match(/type="rotate"/g)).toHaveLength(2);
    expect(svg.match(/type="rotate"/g)).toHaveLength(2);
  });

  it("writes the filter of a group in two parts once", () => {
    const drawing = drawingWith();
    drawing.update([
      { ...BOX, id: "between" },
      { ...BOX, id: "b" },
    ]);
    const group = drawing.group(["a", "b"]) as string;
    drawing.update([{ id: group, filter: [mosaic] }]);
    drawing.update([{ id: "between", z: { above: "a" } }]);
    const svg = toAnimatedSVG(drawing);
    expect(svg.match(/<filter /g)).toHaveLength(1);
    expect(putsOn(svg)).toHaveLength(2);
  });

  it("leaves toSVG as it is without filters", () => {
    const drawing = drawingWith(undefined, { filter: [mosaic, glitch] });
    expect(drawing.toSVG()).toBe(drawingWith().toSVG());
  });
});
