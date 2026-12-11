import { describe, expect, it } from "vitest";
import {
  type Drawing,
  type DrawOptions,
  editTool,
  eraserTool,
  isValidationError,
  lineTool,
  moveTool,
  type PathInfo,
  type PathStyle,
  type PathUpdate,
  penTool,
  polylineTool,
  shapeTool,
  type ToBlobOptions,
  type ToSVGOptions,
  ValidationError,
  type ValidationIssue,
  zoomGestures,
} from "./index.ts";

describe("public type contracts", () => {
  it("supports symmetric addEventListener/removeEventListener, readonly inputs, and named types", () => {
    const typeChecks = (drawing: Drawing) => {
      const onChange = (_event: Event) => {};
      drawing.addEventListener("change", onChange);
      drawing.removeEventListener("change", onChange);
      drawing.addEventListener("select", onChange);
      drawing.removeEventListener("select", onChange);
      drawing.addEventListener("zoom", onChange);
      drawing.removeEventListener("zoom", onChange);
      drawing.addEventListener("custom", null);
      drawing.removeEventListener("custom", null);

      const p: DOMPoint = drawing.pointOf({ clientX: 10, clientY: 20 });
      const finished: boolean = drawing.finishTool();
      const maxZoom: number = drawing.maxZoom;

      const dash = [8, 4] as const;
      const style: PathStyle = { strokeStyle: "#000", lineDash: dash };
      const first = drawing.paths[0];
      const info: PathInfo | undefined = first ? drawing.get(first) : undefined;
      const update: PathUpdate = { style, hidden: false };
      const svgOpts: ToSVGOptions = { precision: 2 };
      const blobOpts: ToBlobOptions = { type: "image/png", scale: 2 };
      drawing.toSVG(svgOpts);
      void drawing.toBlob(blobOpts);

      const drawOpts: DrawOptions = { maxZoom: 16, fill: "#ff0" };
      const nullableDrawOpts: DrawOptions = { fill: null };
      const fill: string | null = drawing.fill;
      drawing.fill = "#0f0";
      drawing.fill = null;
      const filledShape = shapeTool({ fillStyle: "#f00" });
      const unfilledShape = shapeTool({ fillStyle: null });

      return {
        p,
        finished,
        maxZoom,
        info,
        update,
        drawOpts,
        nullableDrawOpts,
        fill,
        filledShape,
        unfilledShape,
      };
    };

    expect(typeof typeChecks).toBe("function");
    const err = new ValidationError([
      { path: "d", code: "invalid_path", offset: 3, message: "bad" },
    ]);
    expect(err).toBeInstanceOf(ValidationError);
    expect(isValidationError(err)).toBe(true);
    const issue: ValidationIssue | undefined = err.issues[0];
    expect(issue).toEqual({ path: "d", code: "invalid_path", offset: 3, message: "bad" });
  });
});

describe("eager tool option validation", () => {
  const longColor = "a".repeat(201);

  it("penTool validates strokeStyle, lineWidth, and minDistance eagerly", () => {
    expect(() => penTool({ strokeStyle: 123 as never })).toThrow(TypeError);
    expect(() => penTool({ strokeStyle: longColor })).toThrow(RangeError);
    expect(() => penTool({ lineWidth: "2" as never })).toThrow(TypeError);
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => penTool({ lineWidth: bad })).toThrow(RangeError);
    }
    expect(() => penTool({ minDistance: "1" as never })).toThrow(TypeError);
    for (const bad of [-0.1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => penTool({ minDistance: bad })).toThrow(RangeError);
    }
    expect(() => penTool({ minDistance: 0 })).not.toThrow();
  });

  it("lineTool and polylineTool validate strokeStyle, lineWidth, lineCap, and minLength eagerly", () => {
    for (const make of [lineTool, polylineTool]) {
      expect(() => make({ strokeStyle: null as never })).toThrow(TypeError);
      expect(() => make({ strokeStyle: longColor })).toThrow(RangeError);
      expect(() => make({ lineWidth: 0 })).toThrow(RangeError);
      expect(() => make({ lineWidth: -2 })).toThrow(RangeError);
      expect(() => make({ lineCap: "flat" as never })).toThrow(TypeError);
      expect(() => make({ minLength: -1 })).toThrow(RangeError);
      expect(() => make({ minLength: "2" as never })).toThrow(TypeError);
      expect(() => make({ minLength: 0 })).not.toThrow();
    }
  });

  it("shapeTool validates shape, strokeStyle, fillStyle, lineWidth, and minSize eagerly", () => {
    expect(() => shapeTool({ shape: "star" as never })).toThrow(TypeError);
    expect(() => shapeTool({ strokeStyle: 1 as never })).toThrow(TypeError);
    expect(() => shapeTool({ strokeStyle: longColor })).toThrow(RangeError);
    expect(() => shapeTool({ fillStyle: 1 as never })).toThrow(TypeError);
    expect(() => shapeTool({ fillStyle: longColor })).toThrow(RangeError);
    expect(() => shapeTool({ fillStyle: null })).not.toThrow();
    expect(() => shapeTool({ lineWidth: 0 })).toThrow(RangeError);
    expect(() => shapeTool({ minSize: -1 })).toThrow(RangeError);
    expect(() => shapeTool({ minSize: Number.NaN })).toThrow(RangeError);
    expect(() => shapeTool({ minSize: 0 })).not.toThrow();
  });

  it("eraserTool validates part and radius eagerly", () => {
    expect(() => eraserTool({ part: "yes" as never })).toThrow(TypeError);
    expect(() => eraserTool({ radius: "8" as never })).toThrow(TypeError);
    for (const bad of [0, -4, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => eraserTool({ radius: bad })).toThrow(RangeError);
      expect(() => eraserTool({ part: true, radius: bad })).toThrow(RangeError);
    }
    expect(() => eraserTool({ radius: () => 12 })).not.toThrow();
  });

  it("moveTool validates tolerance, onSelect, frame, and resize eagerly", () => {
    expect(() => moveTool({ tolerance: "4" as never })).toThrow(TypeError);
    expect(() => moveTool({ tolerance: -1 })).toThrow(RangeError);
    expect(() => moveTool({ tolerance: 0 })).not.toThrow();
    expect(() => moveTool({ onSelect: "fn" as never })).toThrow(TypeError);
    expect(() => moveTool({ frame: true as never })).toThrow(TypeError);
    expect(() => moveTool({ frame: longColor })).toThrow(RangeError);
    expect(() => moveTool({ frame: false })).not.toThrow();
    expect(() => moveTool({ resize: "yes" as never })).toThrow(TypeError);
  });

  it("editTool validates tolerance, onSelect, and color eagerly", () => {
    expect(() => editTool({ tolerance: -1 })).toThrow(RangeError);
    expect(() => editTool({ tolerance: "4" as never })).toThrow(TypeError);
    expect(() => editTool({ onSelect: 1 as never })).toThrow(TypeError);
    expect(() => editTool({ color: false as never })).toThrow(TypeError);
    expect(() => editTool({ color: longColor })).toThrow(RangeError);
  });

  it("zoomGestures validates max and pinchResizesSelection eagerly", () => {
    expect(() => zoomGestures({ max: "8" as never })).toThrow(TypeError);
    for (const bad of [0.5, 0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => zoomGestures({ max: bad })).toThrow(RangeError);
    }
    expect(() => zoomGestures({ pinchResizesSelection: 1 as never })).toThrow(TypeError);
    expect(() => zoomGestures({ max: 16, pinchResizesSelection: false })).not.toThrow();
  });
});
