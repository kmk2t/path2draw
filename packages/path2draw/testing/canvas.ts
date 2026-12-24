import { vi } from "vitest";

const noop = (): undefined => undefined;

function fakeContext(canvas: object): CanvasRenderingContext2D {
  const identity = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  return new Proxy({ getTransform: () => identity } as unknown as CanvasRenderingContext2D, {
    get: (target, key) => (key === "canvas" ? canvas : key in target ? target[key as never] : noop),
    set: (target, key, value) => Reflect.set(target, key, value),
  });
}

class FakeCanvas extends EventTarget {
  width = 300;
  height = 150;
  readonly style: Record<string, string> = {};
  readonly clientWidth: number;
  readonly clientHeight: number;
  constructor(clientWidth: number, clientHeight: number) {
    super();
    this.clientWidth = clientWidth;
    this.clientHeight = clientHeight;
  }
  getContext(): CanvasRenderingContext2D {
    return fakeContext(this);
  }
  getBoundingClientRect(): DOMRect {
    const rect = { x: 0, y: 0, width: this.clientWidth, height: this.clientHeight };
    return { ...rect, left: 0, top: 0, right: rect.width, bottom: rect.height, toJSON: noop };
  }
  hasAttribute(): boolean {
    return false;
  }
  getAttribute(): null {
    return null;
  }
  removeAttribute(): void {}
  setPointerCapture(): void {}
  releasePointerCapture(): void {}
}

export function fakeCanvas(width = 800, height = 600): HTMLCanvasElement {
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("devicePixelRatio", 1);
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("cancelAnimationFrame", noop);
  vi.stubGlobal("getComputedStyle", () => ({
    writingMode: "horizontal-tb",
    getPropertyValue: () => "0px",
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  vi.stubGlobal(
    "OffscreenCanvas",
    class {
      getContext(): CanvasRenderingContext2D {
        return fakeContext(this);
      }
    },
  );
  return new FakeCanvas(width, height) as unknown as HTMLCanvasElement;
}
