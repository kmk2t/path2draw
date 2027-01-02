import { describe, expect, it } from "vitest";
import type { Drawing } from "../publicInterface.ts";
import {
  canvasOf,
  freezeShapes,
  frozenShapes,
  internals,
  onFreeze,
  onPaint,
  type Painter,
} from "./internals.ts";

describe("freezeShapes, frozenShapes and onFreeze", () => {
  it("go through the internals of the drawing", () => {
    const drawing = {} as unknown as Drawing;
    const frozen = new Set(["a", "b"]);
    const got: (readonly string[])[] = [];
    const listeners: (() => void)[] = [];
    let stopped = 0;
    internals.set(drawing, {
      writeShapes: () => true,
      onWrite: () => () => {},
      freezeShapes: (ids) => got.push([...ids]),
      frozenShapes: () => frozen,
      onFreeze(listener) {
        listeners.push(listener);
        return () => {
          stopped++;
        };
      },
      canvas: {} as HTMLCanvasElement,
      onPaint: () => () => {},
      align: () => [],
      patchesOf: () => ({ ids: [], patches: [] }),
      env: undefined,
    });

    freezeShapes(drawing, ["a", "b"]);
    expect(got).toEqual([["a", "b"]]);
    expect(frozenShapes(drawing)).toBe(frozen);

    const listener = () => {};
    const stop = onFreeze(drawing, listener);
    expect(listeners).toEqual([listener]);
    stop();
    expect(stopped).toBe(1);
  });

  it.each([
    ["a drawing without internals", {} as unknown as Drawing],
    ["no drawing", undefined],
  ])("do nothing for %s", (_, drawing) => {
    if (drawing) expect(() => freezeShapes(drawing, ["a"])).not.toThrow();
    expect(frozenShapes(drawing).size).toBe(0);
    if (drawing) {
      const stop = onFreeze(drawing, () => {});
      expect(() => stop()).not.toThrow();
    }
  });
});

describe("canvasOf and onPaint", () => {
  it("go through the internals of the drawing", () => {
    const drawing = {} as unknown as Drawing;
    const canvas = {} as HTMLCanvasElement;
    const painters: Painter[] = [];
    let stopped = 0;
    internals.set(drawing, {
      writeShapes: () => true,
      onWrite: () => () => {},
      freezeShapes: () => {},
      frozenShapes: () => new Set(),
      onFreeze: () => () => {},
      canvas,
      onPaint(painter) {
        painters.push(painter);
        return () => {
          stopped++;
        };
      },
      align: () => [],
      patchesOf: () => ({ ids: [], patches: [] }),
      env: undefined,
    });
    expect(canvasOf(drawing)).toBe(canvas);
    const painter = () => {};
    const stop = onPaint(drawing, painter);
    expect(painters).toEqual([painter]);
    stop();
    expect(stopped).toBe(1);
  });

  it.each([
    ["a drawing without internals", {} as unknown as Drawing],
    ["no drawing", undefined],
  ])("do nothing for %s", (_, drawing) => {
    expect(drawing && canvasOf(drawing)).toBeFalsy();
    if (drawing) expect(() => onPaint(drawing, () => {})()).not.toThrow();
  });
});
