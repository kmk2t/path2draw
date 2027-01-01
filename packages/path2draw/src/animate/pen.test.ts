import { describe, expect, it } from "vitest";
import type { Bounds } from "../core/bounds.ts";
import type { PathShape, ShapeMotion } from "../core/types.ts";
// colocation-ignore: what animates a line, as the SVG has it
import { element } from "../svg/markup.ts";
import type { Stop } from "./cycle.ts";
// colocation-ignore: the motions of the scene, which the pen draws
import { motionsOf } from "./motion.ts";
import { drawnByThePen, masksOf, partAt } from "./pen.ts";

const draw: ShapeMotion = { type: "draw", duration: 10 };
const LINE = { strokeStyle: "#000", lineWidth: 2 };

const shape = (id: string, d: string, rest: Partial<PathShape> = {}): PathShape => ({
  type: "path",
  id,
  z: id,
  d,
  style: LINE,
  ...rest,
});

const sceneOf = (...shapes: PathShape[]) => ({
  shapes: Object.fromEntries(shapes.map((each) => [each.id, each])),
});

function partsAt(seconds: number, ...shapes: PathShape[]) {
  const scene = sceneOf(...shapes);
  const drawn = drawnByThePen(scene, motionsOf(scene));
  return Object.fromEntries([...drawn].map(([id, one]) => [id, partAt(one, seconds)]));
}

const lineAt = (seconds: number, d: string, motion = draw) =>
  partsAt(seconds, shape("a", d, { motion })).a?.d;

const right = ({ x, width }: Bounds) => x + width;

describe("a line that is drawn", () => {
  it("grows at an even pace from its start, after the delay, and is whole at the end", () => {
    expect(lineAt(0, "M0 0H100")).toBe("");
    expect(lineAt(2.5, "M0 0H100")).toBe("M0 0L25 0");
    expect(lineAt(5, "M0 0H100", { ...draw, delay: 4 })).toBe("M0 0L10 0");
    expect(lineAt(10, "M0 0H100")).toBeUndefined();
    expect(lineAt(12.5, "M0 0H100", { ...draw, repeat: "alternate" })).toBe("M0 0L75 0");
  });

  it("is taken away from its end with to out, whole during the delay and gone at the end", () => {
    const out: ShapeMotion = { ...draw, to: "out" };
    expect(lineAt(3, "M0 0H100", { ...out, delay: 4 })).toBeUndefined();
    expect(lineAt(2.5, "M0 0H100", out)).toBe("M0 0L75 0");
    expect(lineAt(10, "M0 0H100", out)).toBe("");
    expect(lineAt(12.5, "M0 0H100", { ...out, repeat: "alternate" })).toBe("M0 0L25 0");
    expect(lineAt(2.5, "M0 0H100", { ...draw, to: "in" })).toBe("M0 0L25 0");
  });

  it("goes along every kind of segment, and closes at the end of a closed line", () => {
    expect(lineAt(5, "M0 0L40 0L40 40L0 40Z")).toBe("M0 0L40 0L40 40");
    expect(lineAt(8.75, "M0 0L40 0L40 40L0 40Z")).toBe("M0 0L40 0L40 40L0 40L0 20");
    expect(lineAt(5, "M0 0Q50 0 100 0")).toBe("M0 0Q25 0 50 0");
    expect(lineAt(5, "M0 0C0 50 100 50 100 0")).toBe("M0 0C0 25 25 37.5 50 37.5");
    expect(lineAt(5, "M0 0A50 50 0 0 1 100 0")).toMatch(/ 50 -50$/);
  });

  it("draws the lines of a path one after the other, a dot too", () => {
    const d = "M0 0H49M0 9H0.01M0 20H49";
    expect(lineAt(2.45, d)).toBe("M0 0L24.5 0");
    expect(lineAt(5.05, d)).toMatch(/^M0 0L49 0M0 9L0\.\d+ 9$/);
    expect(lineAt(7.55, d)).toBe("M0 0L49 0M0 9L0.01 9M0 20L24.5 20");
  });

  it("starts a line without M after Z where the closed one began", () => {
    expect(lineAt(9, "M10 0H20V10H10ZH20")).toMatch(/ZM10 0L15 0$/);
  });
});

describe("a fill, a text and an image", () => {
  const fill = { fillStyle: "#f00" };

  it("fills after the line is drawn, from left to right", () => {
    const box = shape("a", "M0 0H98V48H0Z", { style: { ...LINE, ...fill }, motion: draw });
    const at = (seconds: number) => partsAt(seconds, box).a;
    // 292 of line, and 150 of fill
    expect(at(5)?.clip).toEqual([]);
    const [half] = at((10 * (292 + 75)) / 442)?.clip ?? [];
    expect(half && right(half)).toBeCloseTo(49);
    expect(at(8)?.d).toBe("M0 0L98 0L98 48L0 48L0 0Z");
  });

  it("writes a text line by line, a wide character longer than a narrow one", () => {
    const text = { value: "あい\n\nab", size: 10, family: "serif" } as const;
    const written = shape("a", "M0 0H20V36H0Z", { text, style: fill, motion: draw });
    const at = (seconds: number) => partsAt(seconds, written).a?.clip ?? [];
    expect(at(3)).toHaveLength(1);
    expect(at(9)).toHaveLength(2);
    const [first, last] = at(9.9999) as [Bounds, Bounds];
    expect(right(first)).toBeGreaterThan(40);
    expect([first.y, last.y]).toEqual([-1, 23]);
    expect(right(last)).toBeCloseTo(12, 1);
  });

  it("shows an image from left to right", () => {
    const image = { src: "data:image/png;base64,AAAA", width: 98, height: 8 };
    const clip = partsAt(5, shape("a", "M0 0H98V8H0Z", { image, style: {}, motion: draw })).a?.clip;
    expect(clip?.map(right)).toEqual([49]);
  });
});

describe("a group that is drawn", () => {
  const member = (id: string, groups: string[], motions: object, rest: Partial<PathShape> = {}) =>
    shape(id, "M0 0H100", { groups, groupMotions: { ...motions }, ...rest });

  it("draws its shapes one after the other, from the bottom, as long as they are drawn", () => {
    const g = { g: draw };
    const parts = (seconds: number) =>
      partsAt(
        seconds,
        member("b", ["g"], g, { transform: [3, 0, 0, 3, 0, 0] }),
        member("c", ["g"], g, { hidden: true }),
        member("a", ["g"], g),
      );
    expect(parts(1.25)).toEqual({ a: { d: "M0 0L50 0", clip: [] }, b: { d: "", clip: [] } });
    expect(parts(6.25)).toEqual({
      a: { d: "M0 0L100 0", clip: [] },
      b: { d: "M0 0L50 0", clip: [] },
    });
  });

  it("takes its shapes away one after the other, from the top, with to out", () => {
    const g = { g: { ...draw, to: "out" } };
    const parts = partsAt(2.5, member("a", ["g"], g), member("b", ["g"], g));
    expect(parts.a?.d).toBe("M0 0L100 0");
    expect(parts.b?.d).toBe("M0 0L50 0");
  });

  it("draws a line, a fill and a text in it one after the other", () => {
    const text = { value: "ab", size: 10, family: "serif" } as const;
    const scene = sceneOf(
      member("a", ["g"], { g: draw }),
      member("b", ["g"], { g: draw }, { d: "M0 0H40V40H0Z", style: { fillStyle: "#f00" } }),
      member("c", ["g"], { g: draw }, { d: "M0 0H9V12H0Z", text, style: { fillStyle: "#f00" } }),
    );
    const marks = [...drawnByThePen(scene, motionsOf(scene)).values()].flatMap((one) => one.marks);
    expect(marks.map(({ line }) => !!line)).toEqual([true, false, false]);
    expect(marks[0]?.from).toBe(0);
    expect(marks[1]?.from).toBe(marks[0]?.to);
    expect(marks[2]?.from).toBe(marks[1]?.to);
    expect(marks[2]?.to).toBe(1);
  });

  it("draws its shapes at the same time with order together", () => {
    const g = { g: { ...draw, order: "together" } };
    const parts = partsAt(
      5,
      member("a", ["g"], g),
      member("b", ["g"], g, { d: "M0 0H20", motion: draw }),
    );
    expect(parts).toEqual({ a: { d: "M0 0L50 0", clip: [] }, b: { d: "M0 0L10 0", clip: [] } });
  });

  it("goes before the groups and the shapes in it, and leaves other motions", () => {
    const slow: ShapeMotion = { ...draw, duration: 99 };
    const parts = partsAt(
      5,
      member("a", ["g", "h"], { g: draw, h: slow }, { motion: slow }),
      member("b", ["g"], { g: draw }),
      shape("c", "M0 0H100", { motion: { type: "blink", duration: 1 } }),
    );
    expect(parts).toEqual({ a: { d: "M0 0L100 0", clip: [] }, b: { d: "", clip: [] } });
  });
});

describe("masksOf", () => {
  const masks = (one: PathShape) => {
    const scene = sceneOf(one);
    const frames: Stop[][] = [];
    const drawn = drawnByThePen(scene, motionsOf(scene)).get(one.id);
    if (!drawn) throw new Error("not drawn");
    const { markup } = masksOf(one, drawn, (stops) => {
      frames.push([...stops]);
      return [element("animate", {})];
    });
    return { markup: markup.join(""), frames };
  };

  it("uncovers each line with a dash longer than it, in its time, and covers nothing at rest", () => {
    const { markup, frames } = masks(shape("a", "M0 0H100M0 9H100", { motion: draw }));
    expect(
      markup.match(/stroke-dasharray="103 105" class="p2d-moving"><animate\/><\/path>/g),
    ).toHaveLength(2);
    expect(markup).not.toContain("dashoffset");
    expect(frames).toEqual([
      [
        { at: 0, value: [104] },
        { at: 0.5, value: [3] },
        { at: 0.5001, value: [0] },
        { at: 1, value: [0] },
      ],
      [
        { at: 0, value: [104] },
        { at: 0.5, value: [104] },
        { at: 0.9999, value: [3] },
        { at: 1, value: [0] },
      ],
    ]);
  });

  it("covers each line in the opposite order with to out", () => {
    const { frames } = masks(shape("a", "M0 0H100M0 9H100", { motion: { ...draw, to: "out" } }));
    const rounded = frames.map((stops) =>
      stops.map(({ at, value }) => [Number(at.toFixed(6)), ...value]),
    );
    expect(rounded).toEqual([
      [
        [0, 0],
        [0.4999, 0],
        [0.5, 3],
        [1, 104],
      ],
      [
        [0, 0],
        [0.0001, 3],
        [0.5, 104],
        [1, 104],
      ],
    ]);
  });

  it("goes on past the start of a closed line, and has a mask of its own for the fill", () => {
    const style = { ...LINE, fillStyle: "#f00" };
    const { markup } = masks(shape("a", "M0 0H40V40H0Z", { style, motion: draw }));
    expect(markup).toContain('d="M0 0L40 0L40 40L0 40L0 0L3 0"');
    expect(markup.match(/<mask id="[^"]*"/g)).toEqual([
      '<mask id="p2d-fill-a"',
      '<mask id="p2d-line-a"',
    ]);
  });
});
