import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
import { fakeStore } from "../../testing/fake-store.ts";
import { ATTACKS, outlineOf } from "../../testing/markup.ts";
// colocation-ignore: a drawing to export
import { attachDrawingToStore, draw } from "../pointer/attach.ts";
import { toAnimatedSVG } from "./animated-svg.ts";
// colocation-ignore: the SVG has to move as the canvas does, which is drawn from these poses
import { easeInOut, movingOf, poseAt } from "./motion.ts";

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

function shownByTheSVG(svg: string, seconds: number, point: readonly [number, number]) {
  const [, name = "", duration, delay, repeat = ""] =
    /style="animation:(\S+) (\S+)s ease-in-out (\S+)s(.*?) both"/.exec(svg) ?? [];
  const frames = svg.split(`@keyframes ${name}{`)[1]?.split("}}")[0] ?? "";
  const steps = [...`${frames}}`.matchAll(/([\w%,]+)\{(\w+):([^}]*)\}/g)];
  const rounds = Math.max(0, seconds - Number(delay)) / Number(duration);
  let progress = Math.min(rounds, 1);
  if (repeat.includes("infinite")) progress = rounds % 1;
  if (repeat.includes("alternate") && Math.floor(rounds) % 2) progress = 1 - progress;

  const valueAt = (position: string) =>
    steps.find(([, at = ""]) => at.split(",").includes(position))?.[3] ?? "";
  const between = (from: string, to: string, share: number): string => {
    const ends = [...to.matchAll(/-?[\d.]+/g)].map(Number);
    let i = 0;
    return from.replace(/-?[\d.]+/g, (start) => {
      const end = ends[i++] as number;
      return (Number(start) + (end - Number(start)) * share).toFixed(9);
    });
  };
  const share = easeInOut;
  const half = valueAt("50%");
  let value: string;
  if (!half) value = between(valueAt("from"), valueAt("to"), share(progress));
  else if (progress < 0.5) value = between(valueAt("0%"), half, share(2 * progress));
  else value = between(half, valueAt("100%"), share(2 * progress - 1));

  if (steps[0]?.[2] === "opacity") return { point: [...point], opacity: Number(value) };
  let [x, y] = point;
  for (const [, change, first = "", second] of [
    ...value.matchAll(/(\w+)\((-?[\d.]+)\w*(?:,(-?[\d.]+)px)?\)/g),
  ].reverse()) {
    const by = Number(first);
    if (change === "translate") [x, y] = [x + by, y + Number(second)];
    else if (change === "scale") [x, y] = [x * by, y * by];
    else {
      const angle = by * 2 * Math.PI;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      [x, y] = [x * cos - y * sin, x * sin + y * cos];
    }
  }
  return { point: [x, y], opacity: 1 };
}

describe("toAnimatedSVG", () => {
  const kinds = [
    { type: "move", x: 30, y: -12.5 },
    { type: "rotate", turns: -0.75 },
    { type: "scale", scale: 1.3 },
    { type: "fade", to: "in" },
    { type: "fade", to: "out" },
    { type: "blink" },
  ] as const;
  const cases = kinds.flatMap((kind) =>
    (["once", "loop", "alternate"] as const).map((repeat) => ({ ...kind, repeat })),
  );

  it.each(cases)("writes @keyframes that match the canvas: $type $to $repeat", (kind) => {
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
    expect(svg.replace(/<style>.*<\/style>/, "").replace(/<g style="[^"]*">(.*?)<\/g>/, "$1")).toBe(
      drawing.toSVG(),
    );
    drawing.destroy();
  });

  it("stands still for a person who asked for less motion", () => {
    const svg = toAnimatedSVG(drawingWith({ type: "blink", duration: 1 }));
    expect(svg).toMatch(
      /<style>@media \(prefers-reduced-motion:no-preference\)\{@keyframes .*\}<\/style>/,
    );
  });

  it("moves a shape inside its shadow, which does not turn, and makes room for all of it", () => {
    const style = { fillStyle: "#f00", shadowColor: "#000", shadowOffsetX: 5 };
    const svg = toAnimatedSVG(drawingWith({ type: "move", x: 300, y: 0, duration: 1 }, { style }));
    expect(svg).toMatch(/<filter id="p2d-a"[^>]* x="100" y="50" width="345" height="20"/);
    expect(svg).toMatch(/<g filter="url\(#p2d-a\)"><g style="animation:[^"]*"><path [^>]*\/><\/g>/);
  });

  it("fades a shape together with its shadow", () => {
    const style = { fillStyle: "#f00", shadowColor: "#000", shadowOffsetX: 5 };
    const svg = toAnimatedSVG(drawingWith({ type: "fade", to: "in", duration: 1 }, { style }));
    expect(svg).toMatch(/<g style="animation:[^"]*"><filter .*<g filter="url\(#p2d-a\)"><path /);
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

  describe("of a group that moves", () => {
    const spin: Motion = { type: "rotate", turns: 1, duration: 1 };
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
        .replace(/ style="animation:(\S+)[^"]*"/g, " $1")
        .replace(/ filter="[^"]*"/g, " filter")
        .replace(/<path [^>]*>/g, "*")
        .replace(/^<svg[^>]*>|<\/svg>$/g, "");

    it("animates the <g> of the group, also when it has one shape", () => {
      const g = { groups: ["g"] };
      const drawing = groupsWith({ g: spin }, { a: g, b: g });
      expect(outline(toAnimatedSVG(drawing))).toBe("<g p2d-group-motion-1>**</g>");
      drawing.remove(["b"]);
      expect(outline(toAnimatedSVG(drawing))).toBe("<g p2d-group-motion-1>*</g>");
    });

    it("has one @keyframes for every <g> of a group that another shape lies between", () => {
      const g = { groups: ["g"] };
      const svg = toAnimatedSVG(groupsWith({ g: fade }, { a: g, between: {}, b: g, c: g }));
      expect(outline(svg)).toBe("<g p2d-group-motion-1>*</g>*<g p2d-group-motion-1>**</g>");
      expect(svg.match(/@keyframes/g)).toHaveLength(1);
    });

    it("turns the shapes one by one inside their filters when one has a shadow", () => {
      const g = { groups: ["g"] };
      const drawing = groupsWith({ g: spin }, { a: { ...g, style: SHADOW }, b: g });
      expect(outline(toAnimatedSVG(drawing))).toBe(
        "<g><g filter><g p2d-group-motion-1>*</g></g><g p2d-group-motion-1>*</g></g>",
      );
    });

    it("keeps the order of the motions when the shadow is only in the outer group", () => {
      const inner = { groups: ["g", "h"] };
      const drawing = groupsWith(
        { g: spin, h: spin, b: spin },
        { a: inner, b: inner, c: { groups: ["g"], style: SHADOW } },
      );
      expect(outline(toAnimatedSVG(drawing))).toBe(
        "<g><g><g p2d-group-motion-1><g p2d-group-motion-2>*</g></g>" +
          "<g p2d-group-motion-1><g p2d-group-motion-2><g p2d-motion-b>*</g></g></g></g>" +
          "<g filter><g p2d-group-motion-1>*</g></g></g>",
      );
    });

    it("fades on the <g>, around the shadows", () => {
      const g = { groups: ["g"], style: SHADOW };
      const drawing = groupsWith({ g: fade }, { a: g, b: g });
      expect(outline(toAnimatedSVG(drawing))).toBe(
        "<g p2d-group-motion-1><g filter>*</g><g filter>*</g></g>",
      );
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
      const animations = [...svg.matchAll(/style="animation:([^"]*)"/g)].map(([, value]) => value);
      expect(animations).toEqual([
        "p2d-motion-a 2.5s ease-in-out 0s infinite both",
        "p2d-motion-b 2.5s ease-in-out 0s infinite both",
      ]);
      expect(svg).toContain("@keyframes p2d-motion-a{0%{opacity:0}20%{opacity:0}100%{opacity:1}}");
      expect(toAnimatedSVG(drawing, { loop: false })).toBe(toAnimatedSVG(drawing));
      drawing.destroy();
    });

    it("draws again and again with loop", () => {
      const drawing = drawingWith({ type: "draw", duration: 2 });
      const svg = toAnimatedSVG(drawing, { loop: true });
      expect(svg).toMatch(/animation:p2d-draw-1-a 2s linear 0s infinite both/);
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
  const rulesOf = (svg: string) =>
    (/<style>(.*?)<\/style>/.exec(svg)?.[1] ?? "").replace(/@keyframes [\w-]+\{/g, "@keyframes {");
  const motions = [
    { type: "move", x: 9, y: 9, duration: 1 },
    { type: "fade", to: "in", duration: 1 },
    { type: "draw", duration: 1 },
  ];

  it.each(motions)("adds no markup and no rule from an id: $type", (motion) => {
    for (const loop of [false, true]) {
      const harmless = svgOf(motion, {}, loop);
      for (const id of ATTACKS) {
        const svg = svgOf(motion, { id }, loop);
        expect(outlineOf(svg), id).toBe(outlineOf(harmless));
        expect(rulesOf(svg), id).toBe(rulesOf(harmless));
        const names = [...svg.matchAll(/@keyframes ([\w-]+)\{/g)].map(([, name]) => name);
        const used = [...svg.matchAll(/style="animation:([\w-]+) [\w. -]+"/g)].map(
          ([, name]) => name,
        );
        expect(used.sort(), id).toEqual(names.sort());
        const ids = [...svg.matchAll(/ id="([^"]*)"/g)].map(([, name]) => `url(#${name})`);
        const links = [...svg.matchAll(/="(url[^"]*)"/g)].map(([, link]) => link);
        expect(links.sort(), id).toEqual(ids.sort());
      }
    }
  });

  it.each(["lineCap", "lineJoin"])("adds no markup from the %s of what the pen draws", (key) => {
    const svgWith = (value: string) =>
      svgOf({ type: "draw", duration: 1 }, { style: { ...STYLE, [key]: value } });
    for (const attack of ATTACKS) {
      expect(outlineOf(svgWith(attack)), attack).toBe(outlineOf(svgWith("round")));
    }
  });

  it("adds no markup from the id of a group", () => {
    const motion = { type: "move", x: 9, y: 9, duration: 1 };
    const svgWith = (id: string) => svgOf(motion, { groups: [id], groupMotions: { [id]: motion } });
    for (const attack of ATTACKS) {
      const id = attack.replaceAll("/", "|");
      expect(outlineOf(svgWith(id)), id).toBe(outlineOf(svgWith("g")));
    }
  });
});
