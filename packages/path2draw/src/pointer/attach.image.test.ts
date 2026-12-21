import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
import { isValidationError } from "../../testing/validation-error.ts";
import { draw } from "./attach.ts";

const BOX = "M0 0H40V30H0Z";
const PNG = "data:image/png;base64,AAAA";
const PHOTO = { src: PNG, width: 40, height: 30 } as const;

afterEach(() => vi.unstubAllGlobals());

function withImage() {
  const drawing = draw(fakeCanvas(), { width: 200, height: 100 });
  drawing.update([{ id: "i", d: BOX, image: PHOTO }]);
  return drawing;
}

describe("drawing.update with an image", () => {
  it("adds an image shape: its ShapeData has the image, frozen, and the box as d", () => {
    const drawing = withImage();
    const [shape] = drawing.shapes;
    expect(shape).toEqual({ id: "i", z: expect.any(String), d: BOX, style: {}, image: PHOTO });
    expect(Object.isFrozen(shape?.image)).toBe(true);
    drawing.destroy();
  });

  it("adds it without an id too, and gives the id back", () => {
    const drawing = draw(fakeCanvas(), { width: 200, height: 100 });
    const [id] = drawing.update([{ d: BOX, image: PHOTO }]);
    expect(drawing.getByIds([id as string])[0]?.image).toEqual(PHOTO);
    drawing.destroy();
  });

  it("keeps the image when other properties change", () => {
    const drawing = withImage();
    drawing.update([{ id: "i", style: { globalAlpha: 0.5 }, transform: [2, 0, 0, 2, 5, 5] }]);
    expect(drawing.getByIds(["i"])[0]?.image).toEqual(PHOTO);
    drawing.destroy();
  });

  it("replaces the whole image, in one undo step that undo() takes back", () => {
    const drawing = withImage();
    const next = { src: "data:image/jpeg;base64,BBBB", width: 80, height: 60 };
    drawing.update([{ id: "i", d: "M0 0H80V60H0Z", image: next }]);
    expect(drawing.getByIds(["i"])[0]).toMatchObject({ d: "M0 0H80V60H0Z", image: next });
    drawing.undo();
    expect(drawing.getByIds(["i"])[0]).toMatchObject({ d: BOX, image: PHOTO });
    drawing.destroy();
  });

  it("writes nothing when the image is the same", () => {
    const drawing = withImage();
    const before = drawing.shapes;
    drawing.update([{ id: "i", image: { ...PHOTO } }]);
    expect(drawing.shapes).toBe(before);
    drawing.destroy();
  });

  it("writes it again when only its size changes", () => {
    const drawing = withImage();
    drawing.update([{ id: "i", image: { ...PHOTO, width: 41 } }]);
    expect(drawing.getByIds(["i"])[0]?.image).toEqual({ ...PHOTO, width: 41 });
    drawing.destroy();
  });

  it("does not keep the object it was given", () => {
    const drawing = draw(fakeCanvas(), { width: 200, height: 100 });
    const image = { ...PHOTO, src: PNG as string };
    drawing.update([{ id: "i", d: BOX, image }]);
    image.src = "data:image/png;base64,CCCC";
    expect(drawing.getByIds(["i"])[0]?.image?.src).toBe(PNG);
    drawing.destroy();
  });

  it.each([
    ["a src that is a URL", { ...PHOTO, src: "https://example.com/a.png" }, "shape.image.src"],
    ["a src of an SVG", { ...PHOTO, src: "data:image/svg+xml;base64,AAAA" }, "shape.image.src"],
    ["a width of 0", { ...PHOTO, width: 0 }, "shape.image.width"],
    ["a height that is not a number", { ...PHOTO, height: "3" }, "shape.image.height"],
    ["a property it does not know", { ...PHOTO, width: 41, alt: "x" }, "shape.image.alt"],
  ])("%s is a ValidationError with its place, and writes nothing", (_, image, path) => {
    const drawing = withImage();
    const before = drawing.shapes;
    let error: unknown;
    try {
      drawing.update([{ id: "i", image: image as never }]);
    } catch (thrown) {
      error = thrown;
    }
    expect(isValidationError(error) && error.issues.map((i) => i.path)).toEqual([path]);
    expect(drawing.shapes).toBe(before);
    drawing.destroy();
  });

  it("an image that is not an object is a TypeError", () => {
    const drawing = withImage();
    expect(() => drawing.update([{ id: "i", image: PNG as never }])).toThrow(TypeError);
    drawing.destroy();
  });

  it("is not also a text: a ValidationError", () => {
    const drawing = withImage();
    const text = { value: "a", size: 10, family: "serif" } as const;
    expect(() => drawing.update([{ id: "i", text }])).toThrow(/text or an image/);
    drawing.destroy();
  });

  it("is selected with its box as the bounds of the selection, after its transform", () => {
    vi.stubGlobal(
      "DOMRectReadOnly",
      class {
        constructor(...[x, y, width, height]: number[]) {
          Object.assign(this, { x, y, width, height });
        }
      },
    );
    const drawing = withImage();
    drawing.update([{ id: "i", transform: [2, 0, 0, 2, 10, 20] }]);
    expect(drawing.select(["i"])).toBe(true);
    expect(drawing.selection.shapes[0]?.image).toEqual(PHOTO);
    expect({ ...drawing.selection.bounds }).toEqual({ x: 10, y: 20, width: 80, height: 60 });
    drawing.destroy();
  });

  it("toSVG writes it as an <image>", () => {
    const drawing = withImage();
    expect(drawing.toSVG()).toContain(`<image href="${PNG}" x="0" y="0" width="40" height="30"`);
    drawing.destroy();
  });

  it("is saved by toJSON, and opens again unchanged", () => {
    const drawing = withImage();
    const saved = JSON.parse(JSON.stringify(drawing.toJSON()));
    drawing.destroy();
    expect(saved.shapes.i).toEqual({
      type: "path",
      id: "i",
      z: expect.any(String),
      d: BOX,
      style: {},
      image: PHOTO,
    });
    const again = draw(fakeCanvas(), { data: saved });
    expect(again.toJSON()).toEqual(saved);
    expect(again.getByIds(["i"])[0]?.image).toEqual(PHOTO);
    again.destroy();
  });

  it("is a preview too", () => {
    const drawing = draw(fakeCanvas(), { width: 200, height: 100 });
    drawing.preview({ d: BOX, image: PHOTO });
    drawing.preview(null);
    expect(drawing.shapes).toEqual([]);
    drawing.destroy();
  });
});

describe("drawing an image", () => {
  class FakeImage {
    static made: FakeImage[] = [];
    src = "";
    settle!: () => void;
    done = new Promise<void>((resolve) => {
      this.settle = resolve;
    });
    constructor() {
      FakeImage.made.push(this);
    }
    decode(): Promise<void> {
      return this.done;
    }
  }

  function canvasThatRecords() {
    const canvas = fakeCanvas();
    const drawn: unknown[][] = [];
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    const state: Record<string, unknown> = {};
    const ctx = new Proxy(state, {
      get: (target, key) =>
        key === "drawImage"
          ? (...args: unknown[]) => drawn.push(args)
          : key in target
            ? target[key as string]
            : () => undefined,
      set: (target, key, value) => Reflect.set(target, key, value),
    });
    canvas.getContext = (() => ctx) as never;
    const frame = () => {
      for (const callback of frames.splice(0)) callback(0);
    };
    return { canvas, drawn, frame, frames };
  }

  it("draws an image on the frame after it is decoded, and not before", async () => {
    FakeImage.made = [];
    vi.stubGlobal("Image", FakeImage);
    const { canvas, drawn, frame, frames } = canvasThatRecords();
    const drawing = draw(canvas, { width: 200, height: 100 });
    drawing.update([{ id: "i", d: BOX, image: PHOTO }]);
    frame();
    expect(drawn).toEqual([]);
    expect(FakeImage.made.map((image) => image.src)).toEqual([PNG]);
    FakeImage.made[0]?.settle();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(frames.length).toBeGreaterThan(0);
    frame();
    expect(drawn).toEqual([[FakeImage.made[0], 0, 0, 40, 30]]);
    drawing.destroy();
  });

  it("decodes the image of a shape that is not in view too, so that it is ready when scrolled to", () => {
    FakeImage.made = [];
    vi.stubGlobal("Image", FakeImage);
    const { canvas, frame } = canvasThatRecords();
    const drawing = draw(canvas, { width: 200, height: 100 });
    drawing.update([{ id: "far", d: BOX, image: PHOTO, transform: [1, 0, 0, 1, 5000, 5000] }]);
    frame();
    expect(FakeImage.made).toHaveLength(1);
    drawing.destroy();
  });
});
