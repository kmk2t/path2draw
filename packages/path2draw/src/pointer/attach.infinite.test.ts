import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
import sample from "../../testing/fixtures/drawing-schema-1.json" with { type: "json" };
import { draw } from "./attach.ts";

beforeEach(() => {
  vi.stubGlobal(
    "DOMPoint",
    class {
      readonly x: number;
      readonly y: number;
      constructor(x = 0, y = 0) {
        this.x = x;
        this.y = y;
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("draw without width and height", () => {
  it("is an infinite canvas: width and height are Infinity", () => {
    const drawing = draw(fakeCanvas());
    expect(drawing.width).toBe(Number.POSITIVE_INFINITY);
    expect(drawing.height).toBe(Number.POSITIVE_INFINITY);
    drawing.destroy();
  });

  it("needs no CSS size of the canvas", () => {
    const drawing = draw(fakeCanvas(0, 0));
    expect(drawing.width).toBe(Number.POSITIVE_INFINITY);
    drawing.destroy();
  });

  it("is saved as infinite: true with no size, and opens infinite again", () => {
    const drawing = draw(fakeCanvas(), { background: "#fff" });
    drawing.update([{ id: "a", d: "M-10 -10L20 20", style: { strokeStyle: "#000" } }]);
    const saved = JSON.parse(JSON.stringify(drawing.toJSON()));
    drawing.destroy();
    expect(saved).toEqual({
      schema: 2,
      infinite: true,
      background: "#fff",
      shapes: { a: expect.objectContaining({ d: "M-10 -10L20 20" }) },
    });
    const again = draw(fakeCanvas(), { data: saved });
    expect(again.width).toBe(Number.POSITIVE_INFINITY);
    expect(again.toJSON()).toEqual(saved);
    again.destroy();
  });

  it("toSVG is the box around what is drawn", () => {
    const drawing = draw(fakeCanvas());
    drawing.update([{ id: "a", d: "M-100 -100H0V0H-100Z", style: { fillStyle: "#000" } }]);
    expect(drawing.toSVG()).toContain('viewBox="-116 -116 132 132"');
    drawing.destroy();
  });

  it("only one of width and height is a RangeError", () => {
    expect(() => draw(fakeCanvas(), { width: 100 })).toThrow(RangeError);
    expect(() => draw(fakeCanvas(), { height: 100 })).toThrow(RangeError);
  });

  it('fit "contain" or "width", and panMargin, are a RangeError', () => {
    expect(() => draw(fakeCanvas(), { fit: "contain" })).toThrow(RangeError);
    expect(() => draw(fakeCanvas(), { fit: "width" })).toThrow(RangeError);
    expect(() => draw(fakeCanvas(), { panMargin: 0.5 })).toThrow(RangeError);
    const infinite = { schema: 2, infinite: true, shapes: {} } as never;
    expect(() => draw(fakeCanvas(), { data: infinite, panMargin: 0 })).toThrow(RangeError);
  });

  it("fit { width } is used, and changeCanvas with fit contain or width is a RangeError that changes nothing", () => {
    const drawing = draw(fakeCanvas(), { fit: { width: 400 } });
    expect(drawing.view.fit).toEqual({ width: 400 });
    expect(() => drawing.changeCanvas({ fit: "contain" })).toThrow(RangeError);
    expect(() => drawing.changeCanvas({ fit: "width", zoom: 2 })).toThrow(RangeError);
    expect(drawing.view).toEqual({ fit: { width: 400 }, zoom: 1, maxZoom: 8 });
    drawing.destroy();
  });

  it("zoom 1 shows one drawing unit per CSS pixel by default: the fit is the CSS width of the canvas", () => {
    const drawing = draw(fakeCanvas(640, 480));
    expect(drawing.view.fit).toEqual({ width: 640 });
    drawing.destroy();
  });

  it("zooms out to 10%", () => {
    const drawing = draw(fakeCanvas());
    drawing.changeCanvas({ zoom: 0.01 });
    expect(drawing.view.zoom).toBe(0.1);
    drawing.destroy();
  });

  it("pointOf has no edge: it gives negative drawing units left of and above the start", () => {
    const drawing = draw(fakeCanvas(800, 600));
    drawing.changeCanvas({ scrollBy: { x: -1000, y: -500 } });
    const point = drawing.pointOf({ clientX: 0, clientY: 0 });
    expect([point.x, point.y]).toEqual([-1000, -500]);
    drawing.changeCanvas({ reset: true });
    const start = drawing.pointOf({ clientX: 0, clientY: 0 });
    expect([start.x, start.y]).toEqual([0, 0]);
    drawing.destroy();
  });

  it("a loaded drawing starts at the top left of what is drawn", () => {
    const data = {
      schema: 2,
      infinite: true,
      shapes: {
        a: {
          type: "path",
          id: "a",
          z: "G",
          d: "M500 300H600V400H500Z",
          style: { fillStyle: "#000" },
        },
      },
    } as never;
    const drawing = draw(fakeCanvas(800, 600), { data });
    const corner = drawing.pointOf({ clientX: 0, clientY: 0 });
    expect([corner.x, corner.y]).toEqual([484, 284]);
    drawing.changeCanvas({ scrollBy: { x: 50, y: 50 } });
    drawing.changeCanvas({ reset: true });
    const again = drawing.pointOf({ clientX: 0, clientY: 0 });
    expect([again.x, again.y]).toEqual([484, 284]);
    drawing.destroy();
  });
});

describe("draw with width and height", () => {
  it("is a sheet of that size, as before", () => {
    const drawing = draw(fakeCanvas(), { width: 40, height: 30 });
    expect([drawing.width, drawing.height]).toEqual([40, 30]);
    expect(drawing.view.fit).toBe("contain");
    drawing.changeCanvas({ zoom: 0.1 });
    expect(drawing.view.zoom).toBe(1);
    drawing.destroy();
  });

  it("data saved with a size opens as a sheet of that size", () => {
    const drawing = draw(fakeCanvas(), { data: sample });
    expect([drawing.width, drawing.height]).toEqual([800, 600]);
    drawing.destroy();
  });
});
