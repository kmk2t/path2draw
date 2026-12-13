import { describe, expect, it } from "vitest";
import { scrollOnDrawing, viewRange } from "./view-range.ts";

describe("viewRange", () => {
  describe("without panMargin", () => {
    it("keeps the view inside a drawing longer than the view", () => {
      expect(viewRange(300, 800)).toEqual({ home: 0, lo: 0, hi: 500 });
      expect(viewRange(800, 800)).toEqual({ home: 0, lo: 0, hi: 0 });
    });

    it("keeps a drawing shorter than the view at the start", () => {
      expect(viewRange(800, 300)).toEqual({ home: 0, lo: 0, hi: 0 });
    });
  });

  describe("with panMargin 0.5", () => {
    it("lets each end of a longer drawing come to the middle of the view", () => {
      expect(viewRange(300, 800, 0.5)).toEqual({ home: 0, lo: -150, hi: 650 });
    });

    it("lets each end of a shorter drawing come to the middle of the view, from the middle", () => {
      expect(viewRange(800, 300, 0.5)).toEqual({ home: -250, lo: -400, hi: -100 });
    });

    it.each([
      [300, 800],
      [800, 300],
      [500, 500],
      [1, 1000],
      [1000, 1],
    ])("is [-shown / 2, size - shown / 2] for a view of %d on a drawing of %d", (shown, size) => {
      const { lo, hi } = viewRange(shown, size, 0.5);
      expect(lo).toBeCloseTo(-shown / 2, 9);
      expect(hi).toBeCloseTo(size - shown / 2, 9);
    });
  });

  describe("with panMargin 0", () => {
    it("fixes a shorter drawing in the middle", () => {
      expect(viewRange(800, 300, 0)).toEqual({ home: -250, lo: -250, hi: -250 });
    });

    it("keeps the view inside a longer drawing", () => {
      expect(viewRange(300, 800, 0)).toEqual({ home: 0, lo: 0, hi: 500 });
    });
  });

  it.each([0, 0.3, 0.5, 1])(
    "has no jump where the drawing is as long as the view (panMargin %d)",
    (panMargin) => {
      const size = 600;
      const shorter = viewRange(size + 1e-6, size, panMargin);
      const same = viewRange(size, size, panMargin);
      const longer = viewRange(size - 1e-6, size, panMargin);
      for (const key of ["home", "lo", "hi"] as const) {
        expect(shorter[key]).toBeCloseTo(same[key], 4);
        expect(longer[key]).toBeCloseTo(same[key], 4);
      }
      expect(same.lo).toBeCloseTo(-panMargin * size, 9);
      expect(same.hi).toBeCloseTo(panMargin * size, 9);
    },
  );

  it("has the home inside the range for any margin", () => {
    for (const panMargin of [undefined, 0, 0.3, 0.5, 1]) {
      for (const [shown, size] of [
        [300, 800],
        [800, 300],
        [500, 500],
      ] as const) {
        const { home, lo, hi } = viewRange(shown, size, panMargin);
        expect(lo).toBeLessThanOrEqual(home);
        expect(hi).toBeGreaterThanOrEqual(home);
      }
    }
  });
});

describe("scrollOnDrawing", () => {
  it("stops at the ends of a longer drawing", () => {
    expect(scrollOnDrawing(-40, 100, 300, 800, 0.5)).toBe(0);
    expect(scrollOnDrawing(900, 100, 300, 800, 0.5)).toBe(500);
    expect(scrollOnDrawing(250, 100, 300, 800, 0.5)).toBe(250);
  });

  it("moves a view that is in the margin only towards the drawing", () => {
    expect(scrollOnDrawing(-140, -100, 300, 800, 0.5)).toBe(-100);
    expect(scrollOnDrawing(-60, -100, 300, 800, 0.5)).toBe(-60);
    expect(scrollOnDrawing(700, 600, 300, 800, 0.5)).toBe(600);
    expect(scrollOnDrawing(540, 600, 300, 800, 0.5)).toBe(540);
  });

  it("leaves a shorter drawing in the middle, and brings one that was moved back to it only", () => {
    expect(scrollOnDrawing(-200, -250, 800, 300, 0.5)).toBe(-250);
    expect(scrollOnDrawing(-300, -250, 800, 300, 0.5)).toBe(-250);
    expect(scrollOnDrawing(-200, -380, 800, 300, 0.5)).toBe(-250);
    expect(scrollOnDrawing(-400, -380, 800, 300, 0.5)).toBe(-380);
  });

  it("is the range of the view without panMargin", () => {
    expect(scrollOnDrawing(-40, 100, 300, 800)).toBe(0);
    expect(scrollOnDrawing(900, 100, 300, 800)).toBe(500);
    expect(scrollOnDrawing(40, 0, 800, 300)).toBe(0);
  });
});
