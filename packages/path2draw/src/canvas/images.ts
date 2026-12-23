import { colorMatrices } from "../core/color-matrices.ts";
import { imageOf } from "../core/image.ts";
import type { Scene, ShapeImage } from "../core/types.ts";
import { adjustedPicture } from "./picture.ts";

export interface ImageStore {
  get(image: ShapeImage): CanvasImageSource | undefined;
  ready(scene: Scene): Promise<void>;
  use(scene: Scene): void;
}

type Entry =
  | { state: "loading"; done: Promise<void> }
  | { state: "ready"; element: HTMLImageElement }
  | { state: "failed" };

export function createImageStore(onLoad?: () => void): ImageStore {
  const entries = new Map<string, Entry>();
  let asked = new Set<string>();
  const adjusted = new WeakMap<ShapeImage, CanvasImageSource>();

  const start = (src: string): Entry => {
    const known = entries.get(src);
    if (known) return known;
    if (typeof Image !== "function") {
      const failed: Entry = { state: "failed" };
      entries.set(src, failed);
      return failed;
    }
    const element = new Image();
    element.src = src;
    const loading: Entry = {
      state: "loading",
      done: element.decode().then(
        () => {
          if (entries.get(src) !== loading) return;
          entries.set(src, { state: "ready", element });
          onLoad?.();
        },
        () => {
          if (entries.get(src) === loading) entries.set(src, { state: "failed" });
        },
      ),
    };
    entries.set(src, loading);
    return loading;
  };

  return {
    get(image) {
      asked.add(image.src);
      const entry = start(image.src);
      if (entry.state !== "ready") return undefined;
      const picture = adjusted.get(image) ?? adjustedPicture(entry.element, colorMatrices(image));
      adjusted.set(image, picture);
      return picture;
    },
    async ready(scene) {
      const waits: Promise<void>[] = [];
      for (const shape of Object.values(scene.shapes)) {
        const image = imageOf(shape);
        if (!image || shape.hidden) continue;
        const entry = start(image.src);
        if (entry.state === "loading") waits.push(entry.done);
      }
      await Promise.all(waits);
    },
    use(scene) {
      const used = new Set<string>();
      for (const shape of Object.values(scene.shapes)) {
        const image = imageOf(shape);
        if (!image) continue;
        used.add(image.src);
        start(image.src);
      }
      for (const src of entries.keys()) if (!used.has(src) && !asked.has(src)) entries.delete(src);
      asked = new Set();
    },
  };
}
