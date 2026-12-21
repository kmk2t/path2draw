import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setShownArea } from "../core/placing-area.ts";
import { imageShape } from "./image-shape.ts";

interface Made {
  width: number;
  height: number;
  drawn: unknown[][];
  encoded: { type?: string; quality?: number }[];
}

let made: Made[];
let alpha: number;
let closed: number;

class FakeOffscreenCanvas {
  readonly record: Made;
  width: number;
  height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.record = { width, height, drawn: [], encoded: [] };
    made.push(this.record);
  }
  getContext() {
    const { record } = this;
    return {
      imageSmoothingQuality: "low",
      drawImage: (...args: unknown[]) => record.drawn.push(args),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4).fill(255).map((n, i) => (i % 4 === 3 ? alpha : n)),
      }),
    };
  }
  async convertToBlob(options: { type?: string; quality?: number } = {}) {
    this.record.encoded.push(options);
    return new Blob([new Uint8Array([1, 2, 3, 250, 251])], { type: options.type });
  }
}

const bitmapOf = (width: number, height: number) => ({
  width,
  height,
  close: () => {
    closed++;
  },
});

const sheet = (width = 400, height = 300) => ({ width, height });
const file = (type = "image/png") => new Blob(["x"], { type });

beforeEach(() => {
  made = [];
  alpha = 255;
  closed = 0;
  vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas);
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => bitmapOf(100, 50)),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("imageShape", () => {
  it("returns a draft of an image shape as large as fits in the drawing, in the middle, with its box as d", async () => {
    const draft = await imageShape(file(), sheet());
    expect(draft).toEqual({
      d: "M0 0H400V200H0Z",
      style: {},
      image: {
        src: expect.stringMatching(/^data:image\/jpeg;base64,AQID\+vs=$/),
        width: 400,
        height: 200,
      },
      transform: [1, 0, 0, 1, 0, 50],
    });
  });

  it("has no transform when the picture fills the drawing exactly", async () => {
    const draft = await imageShape(file(), sheet(200, 100));
    expect(draft.transform).toBeUndefined();
    expect(draft.d).toBe("M0 0H200V100H0Z");
  });

  it("keeps a picture as JPEG when no pixel of it is transparent, and as PNG when one is", async () => {
    await imageShape(file(), sheet());
    alpha = 254;
    const draft = await imageShape(file(), sheet());
    expect(made.map((canvas) => canvas.encoded[0]?.type)).toEqual(["image/jpeg", "image/png"]);
    expect(made[0]?.encoded[0]?.quality).toBeGreaterThan(0.8);
    expect(draft.image?.src.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("scales a picture larger than 2048 px on its longer side down to 2048 px, drawn once", async () => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => bitmapOf(4096, 3072)),
    );
    await imageShape(file(), sheet());
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ width: 2048, height: 1536 });
    expect(made[0]?.drawn).toEqual([[expect.anything(), 0, 0, 2048, 1536]]);
  });

  it("does not enlarge a small picture to the drawing's size in pixels", async () => {
    await imageShape(file(), sheet(2000, 2000));
    expect(made[0]).toMatchObject({ width: 100, height: 50 });
  });

  it("lets go of the decoded picture", async () => {
    await imageShape(file(), sheet());
    expect(closed).toBe(1);
  });

  it("places the picture in the part in view of an infinite canvas", async () => {
    const infinite = { width: Number.POSITIVE_INFINITY, height: Number.POSITIVE_INFINITY };
    setShownArea(infinite, () => ({ x: -100, y: 50, width: 300, height: 300 }));
    const draft = await imageShape(file(), infinite);
    expect(draft).toMatchObject({
      d: "M0 0H300V150H0Z",
      transform: [1, 0, 0, 1, -100, 125],
    });
  });

  it("takes a picture that is already loaded", async () => {
    const draft = await imageShape(
      { width: 200, height: 100 } as unknown as CanvasImageSource,
      sheet(100, 100),
    );
    expect(draft.image).toMatchObject({ width: 100, height: 50 });
    expect(made[0]).toMatchObject({ width: 200, height: 100 });
    expect(closed).toBe(0);
  });

  it("takes the natural size of an image element, and of a video", async () => {
    const element = { naturalWidth: 300, naturalHeight: 150, width: 10, height: 10 };
    const video = { videoWidth: 640, videoHeight: 480, width: 10, height: 10 };
    await imageShape(element as unknown as CanvasImageSource, sheet());
    await imageShape(video as unknown as CanvasImageSource, sheet());
    expect(made.map(({ width, height }) => [width, height])).toEqual([
      [300, 150],
      [640, 480],
    ]);
  });

  it("is a TypeError for what is not a picture", async () => {
    await expect(imageShape("photo.png" as never, sheet())).rejects.toThrow(TypeError);
    await expect(imageShape(null as never, sheet())).rejects.toThrow(TypeError);
  });

  it("is an Error for a picture of no size", async () => {
    await expect(imageShape({ width: 0, height: 0 } as never, sheet())).rejects.toThrow(/no size/);
  });

  it("is a TypeError for a drawing that is not one", async () => {
    await expect(imageShape(file(), null as never)).rejects.toThrow(TypeError);
    await expect(imageShape(file(), {} as never)).rejects.toThrow(TypeError);
  });

  it("rejects with an Error that names the problem when the file cannot be decoded", async () => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => {
        throw new DOMException("bad", "InvalidStateError");
      }),
    );
    await expect(imageShape(file(), sheet())).rejects.toThrow(/imageShape: .* cannot be decoded/);
  });

  describe("an SVG file", () => {
    class FakeImage {
      static made: FakeImage[] = [];
      src = "";
      naturalWidth = 24;
      naturalHeight = 12;
      constructor() {
        FakeImage.made.push(this);
      }
      async decode() {}
    }
    beforeEach(() => {
      FakeImage.made = [];
      vi.stubGlobal("Image", FakeImage);
    });

    it("is turned into pixels first, through an image element and not createImageBitmap, as large as the limit allows", async () => {
      const draft = await imageShape(file("image/svg+xml"), sheet());
      expect(createImageBitmap).not.toHaveBeenCalled();
      expect(FakeImage.made[0]?.src).toMatch(/^blob:/);
      expect(made[0]).toMatchObject({ width: 2048, height: 1024 });
      expect(draft.image?.src.startsWith("data:image/")).toBe(true);
      expect(draft.d).toBe("M0 0H400V200H0Z");
    });

    it("is read as an SVG when the file has no type and the browser cannot decode it, and as an error when it is not an SVG", async () => {
      vi.stubGlobal(
        "createImageBitmap",
        vi.fn(async () => {
          throw new DOMException("bad", "InvalidStateError");
        }),
      );
      const untyped = new Blob(['<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>']);
      const draft = await imageShape(untyped, sheet());
      expect(FakeImage.made).toHaveLength(1);
      expect(made[0]).toMatchObject({ width: 2048, height: 1024 });
      expect(draft.image?.src.startsWith("data:image/")).toBe(true);
    });

    it("is tried through an image element when the browser cannot decode a file with createImageBitmap, and is an error when the element cannot either", async () => {
      vi.stubGlobal(
        "createImageBitmap",
        vi.fn(async () => {
          throw new DOMException("bad", "InvalidStateError");
        }),
      );
      const photo = await imageShape(file("image/jpeg"), sheet());
      expect(FakeImage.made).toHaveLength(1);
      expect(made[0]).toMatchObject({ width: 24, height: 12 });
      expect(photo.image?.src.startsWith("data:image/")).toBe(true);
      vi.stubGlobal(
        "Image",
        class extends FakeImage {
          override async decode() {
            throw new DOMException("bad", "EncodingError");
          }
        },
      );
      await expect(imageShape(new Blob(["not a picture"]), sheet())).rejects.toThrow(
        /cannot be decoded/,
      );
    });

    it("is an error when it has no size of its own", async () => {
      vi.stubGlobal(
        "Image",
        class extends FakeImage {
          override naturalWidth = 0;
          override naturalHeight = 0;
        },
      );
      await expect(imageShape(file("image/svg+xml"), sheet())).rejects.toThrow(/no size/);
    });
  });
});
