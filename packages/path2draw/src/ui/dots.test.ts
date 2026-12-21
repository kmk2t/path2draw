import { describe, expect, it, vi } from "vitest";
import { dotSpacing, nudgeStep, paintDots } from "./dots.ts";

describe("dotSpacing", () => {
  it("is 24 units at 100%, and doubles or halves as the zoom halves or doubles", () => {
    expect(dotSpacing(1)).toBe(24);
    expect(dotSpacing(2)).toBe(12);
    expect(dotSpacing(4)).toBe(6);
    expect(dotSpacing(0.5)).toBe(48);
    expect(dotSpacing(0.25)).toBe(96);
  });

  it("keeps the dots between about 17 and 34 CSS pixels apart at every zoom from 10% to 800%", () => {
    for (let zoom = 0.1; zoom <= 8; zoom *= 1.05) {
      const onScreen = dotSpacing(zoom) * zoom;
      expect(onScreen).toBeGreaterThanOrEqual(24 / Math.SQRT2 - 1e-9);
      expect(onScreen).toBeLessThanOrEqual(24 * Math.SQRT2 + 1e-9);
    }
  });

  it("changes only at the zoom between two powers of two", () => {
    expect(dotSpacing(1.4)).toBe(24);
    expect(dotSpacing(1.42)).toBe(12);
    expect(dotSpacing(0.71)).toBe(24);
    expect(dotSpacing(0.7)).toBe(48);
  });
});

describe("nudgeStep", () => {
  it("is one CSS pixel, as a power of two", () => {
    expect(nudgeStep(1)).toBe(1);
    expect(nudgeStep(0.25)).toBe(0.25);
    expect(nudgeStep(10)).toBe(8);
    expect(nudgeStep(1 / 8)).toBe(0.125);
    expect(nudgeStep(0.9)).toBe(1);
  });

  it("is 1 for a view that cannot be measured", () => {
    expect(nudgeStep(0)).toBe(1);
    expect(nudgeStep(Number.NaN)).toBe(1);
    expect(nudgeStep(Number.POSITIVE_INFINITY)).toBe(1);
  });
});

describe("paintDots", () => {
  function context(scale: number, e: number, f: number) {
    const arcs: [number, number, number][] = [];
    const ctx = {
      getTransform: () => ({ a: scale, d: scale, e, f }),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      arc: (x: number, y: number, r: number) => arcs.push([x, y, r]),
      fill: vi.fn(),
      fillStyle: "",
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, arcs };
  }

  it("puts a dot on every multiple of the spacing in the view, with a radius of one CSS pixel", () => {
    const { ctx, arcs } = context(1, 0, 0);
    paintDots(ctx, 100, 50, 1);
    const xs = new Set(arcs.map(([x]) => x));
    const ys = new Set(arcs.map(([, y]) => y));
    expect([...xs]).toEqual([0, 24, 48, 72, 96]);
    expect([...ys]).toEqual([0, 24, 48]);
    expect(arcs.every(([, , r]) => r === 1)).toBe(true);
  });

  it("follows a view scrolled to negative coordinates", () => {
    const { ctx, arcs } = context(1, 100, 100);
    paintDots(ctx, 100, 100, 1);
    const xs = [...new Set(arcs.map(([x]) => x))];
    expect(xs).toEqual([-96, -72, -48, -24, 0]);
  });

  it("draws the radius in units at another zoom, on a screen of more pixels", () => {
    const { ctx, arcs } = context(4, 0, 0);
    paintDots(ctx, 100, 100, 2);
    expect(arcs[0]?.[2]).toBe(0.5);
    expect(new Set(arcs.map(([x]) => x))).toEqual(new Set([0, 12, 24]));
  });

  it("draws nothing for a transform that has no scale", () => {
    const { ctx, arcs } = context(0, 0, 0);
    paintDots(ctx, 100, 100, 1);
    expect(arcs).toEqual([]);
  });
});
