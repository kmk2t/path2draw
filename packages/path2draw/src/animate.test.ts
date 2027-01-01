import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCanvas } from "../testing/canvas.ts";
import * as entry from "./animate.ts";
import { draw } from "./index.ts";
// colocation-ignore: the drawing app previews one motion through these
import { canvasOf, playerInternals } from "./pointer/internals.ts";

const { animate } = entry;

let now = 0;
let frames = new Map<number, () => void>();
let made = 0;

beforeEach(() => {
  now = 1000;
  frames = new Map();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function passSeconds(seconds: number): void {
  now += seconds * 1000;
  const due = [...frames.values()];
  frames.clear();
  for (const frame of due) frame();
}

const MOVE = { type: "move", x: 100, y: 0, duration: 2 } as const;

function moving(...motions: object[]) {
  const canvas = fakeCanvas(200, 100);
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => {
    frames.set(++made, f);
    return made;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.stubGlobal("Path2D", class {});
  let places: number[] = [];
  let x = 0;
  const saved: number[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(target, key) {
      if (key === "canvas") return canvas;
      if (key === "save") return () => saved.push(x);
      if (key === "restore") {
        return () => {
          x = saved.pop() ?? 0;
        };
      }
      if (key === "transform") {
        return (...m: number[]) => {
          x += m[4] as number;
        };
      }
      if (key === "fill") return () => places.push(x);
      if (key === "clearRect") {
        return () => {
          places = [];
        };
      }
      return target[key as string] ?? (() => undefined);
    },
    set: (target, key, value) => Reflect.set(target, key, value),
  });
  canvas.getContext = (() => ctx) as never;
  const drawing = draw(canvas, { width: 200, height: 100 });
  drawing.update(
    motions.map((motion, i) => ({
      id: `s${i}`,
      d: "M0 0H10V10H0Z",
      style: { fillStyle: "#f00" },
      motion: motion as typeof MOVE,
    })),
  );
  passSeconds(0);
  return { drawing, player: animate(drawing), places: () => places };
}

describe("path2draw/animate", () => {
  it("exports animate and toAnimatedSVG, and no other value", () => {
    expect(Object.keys(entry)).toEqual(["animate", "toAnimatedSVG"]);
  });
});

describe("the player of a drawing", () => {
  it("draws nothing else until play() is called", () => {
    const { player, places } = moving(MOVE);
    expect(player.playing).toBe(false);
    passSeconds(1);
    expect(places()).toEqual([0]);
  });

  it("draws the shapes where they are at the time, and stops by itself at the end", () => {
    const { player, places } = moving(MOVE);
    player.play();
    expect(player.playing).toBe(true);
    passSeconds(1);
    expect(places()).toEqual([expect.closeTo(50, 6)]);
    passSeconds(0.999);
    expect(places()[0]).toBeGreaterThan(99);
    passSeconds(0.001);
    expect(player.playing).toBe(false);
    expect(places()).toEqual([0]);
    expect(frames.size).toBe(0);
  });

  it("starts the whole drawing again with loop, after the last motion that ends", () => {
    const { player, places } = moving(MOVE, { ...MOVE, duration: 1, delay: 3 });
    expect(player.duration).toBe(4);
    player.play({ loop: true });
    passSeconds(3.5);
    expect(places()).toEqual([100, expect.closeTo(50, 6)]);
    passSeconds(1.5);
    expect(places()).toEqual([expect.closeTo(50, 6), 0]);
    expect(player.playing).toBe(true);
    player.stop();
  });

  it("plays a motion that goes on for ever until stop(), which puts the shapes back", () => {
    const { player, places } = moving({ ...MOVE, repeat: "alternate" });
    expect(player.duration).toBe(0);
    player.play();
    passSeconds(1003);
    expect(places()).toEqual([expect.closeTo(50, 6)]);
    player.stop();
    expect(player.playing).toBe(false);
    expect(places()).toEqual([0]);
    expect(frames.size).toBe(0);
  });

  it("starts again when it plays already", () => {
    const { player, places } = moving(MOVE);
    player.play();
    passSeconds(1.5);
    player.play();
    passSeconds(1);
    expect(places()).toEqual([expect.closeTo(50, 6)]);
    expect(frames.size).toBe(1);
  });

  it("changes no shape and no history, and calls no listener", () => {
    const { drawing, player } = moving(MOVE);
    const before = { shapes: drawing.shapes, saved: drawing.toJSON(), svg: drawing.toSVG() };
    const changed = vi.fn();
    drawing.onChange(changed);
    player.play({ loop: true });
    passSeconds(1);
    expect(drawing.shapes).toBe(before.shapes);
    expect(drawing.toSVG()).toBe(before.svg);
    player.stop();
    expect(drawing.toJSON()).toEqual(before.saved);
    expect(changed).not.toHaveBeenCalled();
    drawing.undo();
    expect(drawing.shapes).toEqual([]);
    expect(drawing.canUndo).toBe(false);
  });

  it("shows a change made while it plays, and ends when no motion is left", () => {
    const { drawing, player, places } = moving(MOVE);
    player.play({ loop: true });
    drawing.update([{ id: "s0", motion: { ...MOVE, x: 60 } }]);
    passSeconds(1);
    expect(places()).toEqual([expect.closeTo(30, 6)]);
    drawing.update([{ id: "s0", motion: null }]);
    passSeconds(0.1);
    expect(player.playing).toBe(false);
  });

  it("does nothing for a drawing without a motion, and for a destroyed one", () => {
    const still = moving();
    still.player.play({ loop: true });
    expect(still.player.playing).toBe(false);

    const { drawing, player } = moving(MOVE);
    player.play();
    drawing.destroy();
    expect(player.playing).toBe(false);
    passSeconds(1);
    expect(frames.size).toBe(0);
    player.play();
    expect(player.playing).toBe(false);
  });

  it("is the same one each time for a drawing", () => {
    const { drawing, player } = moving(MOVE);
    expect(animate(drawing)).toBe(player);
  });

  it("refuses a loop that is not a boolean, and what is not a drawing", () => {
    const { player } = moving(MOVE);
    expect(() => player.play({ loop: 1 as never })).toThrow(TypeError);
    expect(() => animate({} as never)).toThrow(TypeError);
    expect(() => animate(null as never)).toThrow(TypeError);
  });

  it("plays the motion of a group with those of its shapes, and previews it alone", () => {
    const { drawing, player, places } = moving(MOVE, MOVE);
    drawing.update([{ id: "s1", motion: null }]);
    const group = drawing.group(["s0", "s1"]) as string;
    drawing.update([{ id: group, motion: { ...MOVE, x: 40, duration: 4 } }]);
    expect(player.duration).toBe(4);

    player.play();
    passSeconds(2);
    expect(places()).toEqual([expect.closeTo(120, 6), expect.closeTo(20, 6)]);
    passSeconds(2.1);
    expect(player.playing).toBe(false);
    expect(places()).toEqual([0, 0]);

    const inner = playerInternals.get(player);
    expect(inner?.moves(group)).toBe(true);
    inner?.preview(group);
    passSeconds(2);
    expect(places()).toEqual([expect.closeTo(20, 6), expect.closeTo(20, 6)]);
    passSeconds(2.1);
    expect(player.playing).toBe(false);

    drawing.update([{ id: group, motion: null }]);
    expect(inner?.moves(group)).toBe(false);
    expect(inner?.moves()).toBe(true);
  });

  describe("live, while the drawing is edited", () => {
    const near = (...xs: number[]) => xs.map((x) => expect.closeTo(x, 6));
    function live(...motions: object[]) {
      const made = moving(...motions);
      const inner = playerInternals.get(made.player) as NonNullable<
        ReturnType<typeof playerInternals.get>
      >;
      inner.live = true;
      return { ...made, inner };
    }

    it("plays what plays once again a second after the last has ended, and is not playing", () => {
      const { player, places } = live(MOVE, { ...MOVE, duration: 1 });
      expect(player.playing).toBe(false);
      passSeconds(1);
      expect(places()).toEqual(near(50, 100));
      passSeconds(1.5);
      expect(places()).toEqual(near(100, 100));
      passSeconds(1.5);
      expect(places()).toEqual(near(50, 100));
      player.stop();
      expect(places()).toEqual([0, 0]);
      expect(frames.size).toBe(0);
    });

    it("draws nothing while the canvas is not in the page, and goes on when it is back", () => {
      const { drawing, places } = live(MOVE);
      const canvas = canvasOf(drawing) as HTMLCanvasElement;
      passSeconds(1);
      Object.assign(canvas, { isConnected: false });
      passSeconds(1);
      expect(places()).toEqual(near(50));
      Object.assign(canvas, { isConnected: true });
      passSeconds(0);
      expect(places()).toEqual(near(100));
    });

    it("keeps the selected shapes at rest while the others go on, and asks for no frame when nothing moves", () => {
      const { drawing, places } = live(MOVE, MOVE);
      passSeconds(1);
      drawing.select(["s0"]);
      passSeconds(0);
      expect(places()).toEqual(near(0, 50));
      drawing.select(["s0", "s1"]);
      passSeconds(0);
      passSeconds(0);
      expect(places()).toEqual([0, 0]);
      expect(frames.size).toBe(0);
      drawing.select([]);
      passSeconds(0);
      expect(places()).toEqual(near(50, 50));
      expect(frames.size).toBe(1);
    });

    it("keeps the group of a selected shape at rest, but not the motions of the others in it", () => {
      const { drawing, places } = live(MOVE, { ...MOVE, x: 10 });
      const group = drawing.group(["s0", "s1"]) as string;
      drawing.update([{ id: group, motion: { ...MOVE, x: 40 } }]);
      passSeconds(1);
      expect(places()).toEqual(near(70, 25));
      drawing.select(["s0"]);
      passSeconds(0);
      expect(places()).toEqual(near(0, 5));
    });

    it("previews the selected shape from its start while the others go on", () => {
      const { drawing, player, places, inner } = live(MOVE, { ...MOVE, repeat: "alternate" });
      drawing.select(["s0"]);
      passSeconds(1);
      inner.preview("s0");
      passSeconds(0.5);
      const quarter = places()[0] as number;
      expect(quarter).toBeGreaterThan(0);
      expect(quarter).toBeLessThan(50);
      expect(places()[1]).toBeCloseTo(100 - quarter, 6);
      passSeconds(1.6);
      expect(player.playing).toBe(false);
      expect(inner.live).toBe(true);
      expect(places()[0]).toBe(0);
      expect(places()[1]).toBeGreaterThan(0);
    });
  });
});
