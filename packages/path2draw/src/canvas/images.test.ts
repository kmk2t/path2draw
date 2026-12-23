import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Scene, Shape, ShapeImage } from "../core/types.ts";
import { createImageStore } from "./images.ts";

const src = (name: string): string => `data:image/png;base64,${name}`;
const imageOf = (name: string): ShapeImage => ({ src: src(name), width: 40, height: 30 });
const imageShape = (id: string, image: ShapeImage, rest: Partial<Shape> = {}): Shape =>
  ({ type: "path", id, z: id, d: "M0 0H40V30H0Z", style: {}, image, ...rest }) as Shape;
const sceneOf = (...shapes: Shape[]): Scene => ({
  schema: 2,
  width: 100,
  height: 100,
  shapes: Object.fromEntries(shapes.map((s) => [s.id, s])),
});

class FakeImage {
  static made: FakeImage[] = [];
  src = "";
  settle!: { resolve(): void; reject(error: Error): void };
  done = new Promise<void>((resolve, reject) => {
    this.settle = { resolve, reject };
  });
  constructor() {
    FakeImage.made.push(this);
  }
  decode(): Promise<void> {
    return this.done;
  }
  async finish(): Promise<void> {
    this.settle.resolve();
    await this.done;
  }
}

beforeEach(() => {
  FakeImage.made = [];
  vi.stubGlobal("Image", FakeImage);
});
afterEach(() => vi.unstubAllGlobals());

describe("createImageStore", () => {
  it("starts decoding an image the first time it is asked for, and has none to give yet", () => {
    const store = createImageStore();
    expect(store.get(imageOf("AAAA"))).toBeUndefined();
    expect(FakeImage.made.map((image) => image.src)).toEqual([src("AAAA")]);
    expect(store.get(imageOf("AAAA"))).toBeUndefined();
    expect(FakeImage.made).toHaveLength(1);
  });

  it("gives the decoded image once it is ready, and says so with onLoad, once per image", async () => {
    const onLoad = vi.fn();
    const store = createImageStore(onLoad);
    store.get(imageOf("AAAA"));
    store.get(imageOf("BBBB"));
    await FakeImage.made[0]?.finish();
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(store.get(imageOf("AAAA"))).toBe(FakeImage.made[0]);
    expect(store.get(imageOf("BBBB"))).toBeUndefined();
    await FakeImage.made[1]?.finish();
    expect(onLoad).toHaveBeenCalledTimes(2);
    expect(store.get(imageOf("BBBB"))).toBe(FakeImage.made[1]);
  });

  it("decodes a src once, for any number of image objects with it", async () => {
    const store = createImageStore();
    store.get(imageOf("AAAA"));
    await FakeImage.made[0]?.finish();
    const again = { ...imageOf("AAAA"), width: 99 };
    expect(store.get(again)).toBe(FakeImage.made[0]);
    expect(FakeImage.made).toHaveLength(1);
  });

  it("never gives an image that cannot be decoded, does not try it again, and does not call onLoad", async () => {
    const onLoad = vi.fn();
    const store = createImageStore(onLoad);
    store.get(imageOf("AAAA"));
    FakeImage.made[0]?.settle.reject(new Error("broken"));
    await store.ready(sceneOf(imageShape("i", imageOf("AAAA"))));
    expect(store.get(imageOf("AAAA"))).toBeUndefined();
    expect(FakeImage.made).toHaveLength(1);
    expect(onLoad).not.toHaveBeenCalled();
  });

  describe("ready", () => {
    it("waits for every image of the shapes that are shown, and not for other shapes", async () => {
      const store = createImageStore();
      const scene = sceneOf(
        imageShape("a", imageOf("AAAA")),
        imageShape("b", imageOf("BBBB")),
        imageShape("h", imageOf("HHHH"), { hidden: true }),
        { type: "path", id: "p", z: "p", d: "M0 0", style: { fillStyle: "#000" } },
      );
      let done = false;
      const ready = store.ready(scene).then(() => {
        done = true;
      });
      expect(FakeImage.made.map((image) => image.src)).toEqual([src("AAAA"), src("BBBB")]);
      await FakeImage.made[0]?.finish();
      expect(done).toBe(false);
      FakeImage.made[1]?.settle.resolve();
      await ready;
      expect(done).toBe(true);
      expect(store.get(imageOf("AAAA"))).toBe(FakeImage.made[0]);
    });

    it("is done at once for a scene without images", async () => {
      await createImageStore().ready(sceneOf());
      expect(FakeImage.made).toEqual([]);
    });

    it("is also done for an image that cannot be decoded", async () => {
      const store = createImageStore();
      const ready = store.ready(sceneOf(imageShape("a", imageOf("AAAA"))));
      FakeImage.made[0]?.settle.reject(new Error("broken"));
      await expect(ready).resolves.toBeUndefined();
    });
  });

  describe("use", () => {
    it("forgets the images that no shape of the scene has, and keeps the others", async () => {
      const store = createImageStore();
      store.get(imageOf("AAAA"));
      store.get(imageOf("BBBB"));
      await Promise.all(FakeImage.made.map((image) => image.finish()));
      const scene = sceneOf(imageShape("a", imageOf("BBBB")));
      store.use(scene);
      store.use(scene);
      expect(store.get(imageOf("BBBB"))).toBe(FakeImage.made[1]);
      expect(store.get(imageOf("AAAA"))).toBeUndefined();
      expect(FakeImage.made.map((image) => image.src)).toEqual([
        src("AAAA"),
        src("BBBB"),
        src("AAAA"),
      ]);
    });

    it("keeps for one more use an image that was asked for and no shape of the scene has, as a peer's shape being moved", async () => {
      const store = createImageStore();
      const scene = sceneOf(imageShape("a", imageOf("BBBB")));
      const frame = () => {
        store.use(scene);
        return store.get(imageOf("PEER"));
      };
      frame();
      await FakeImage.made.find((image) => image.src === src("PEER"))?.finish();
      expect(frame()).toBeDefined();
      expect(frame()).toBeDefined();
      expect(FakeImage.made.filter((image) => image.src === src("PEER"))).toHaveLength(1);
      store.use(scene);
      store.use(scene);
      expect(store.get(imageOf("PEER"))).toBeUndefined();
    });

    it("starts decoding the images of every shape, hidden ones too, so that they are ready when shown", () => {
      const store = createImageStore();
      store.use(
        sceneOf(
          imageShape("a", imageOf("AAAA")),
          imageShape("h", imageOf("HHHH"), { hidden: true }),
        ),
      );
      expect(FakeImage.made.map((image) => image.src)).toEqual([src("AAAA"), src("HHHH")]);
    });

    it("keeps the image of a hidden shape, which can be shown again", async () => {
      const store = createImageStore();
      store.get(imageOf("AAAA"));
      await FakeImage.made[0]?.finish();
      store.use(sceneOf(imageShape("a", imageOf("AAAA"), { hidden: true })));
      expect(store.get(imageOf("AAAA"))).toBe(FakeImage.made[0]);
    });

    it("lets an image that finishes after it was forgotten go", async () => {
      const onLoad = vi.fn();
      const store = createImageStore(onLoad);
      store.get(imageOf("AAAA"));
      store.use(sceneOf());
      store.use(sceneOf());
      await FakeImage.made[0]?.finish();
      expect(onLoad).not.toHaveBeenCalled();
      expect(store.get(imageOf("AAAA"))).toBeUndefined();
    });
  });

  it("has nothing to give, and is ready, where there is no Image (Node)", async () => {
    vi.unstubAllGlobals();
    vi.stubGlobal("Image", undefined);
    const store = createImageStore();
    expect(store.get(imageOf("AAAA"))).toBeUndefined();
    await expect(store.ready(sceneOf(imageShape("a", imageOf("AAAA"))))).resolves.toBeUndefined();
  });
});

describe("an image with adjusted colors", () => {
  let made = 0;
  beforeEach(() => {
    made = 0;
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        constructor() {
          made++;
        }
        getContext() {
          return {
            drawImage() {},
            getImageData: () => ({ data: new Uint8ClampedArray(4) }),
            putImageData() {},
          };
        }
      },
    );
  });

  it("is another picture than the file, made once for as long as the image is not changed", async () => {
    const store = createImageStore();
    const gray = { ...imageOf("AAAA"), grayscale: 1 };
    store.get(gray);
    await FakeImage.made[0]?.finish();
    const picture = store.get(gray);
    expect(picture).toBeInstanceOf(OffscreenCanvas);
    store.use(sceneOf(imageShape("a", gray)));
    expect(store.get(gray)).toBe(picture);
    expect(made).toBe(1);
    expect(store.get({ ...gray, grayscale: 0.5 })).not.toBe(picture);
    expect(store.get(imageOf("AAAA"))).toBe(FakeImage.made[0]);
    expect(FakeImage.made).toHaveLength(1);
  });
});
