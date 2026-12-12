import { type Drawing, type DrawOptions, draw, penTool } from "path2draw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubEncoder } from "../../testing/encoder.ts";
import { frames, LEFT, TOP } from "../../testing/pen-input.ts";
import { later } from "../../testing/ui.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

function pretendRatio(ratio: number): void {
  const before = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
  Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: ratio });
  later(() => {
    if (before) Object.defineProperty(window, "devicePixelRatio", before);
    else Reflect.deleteProperty(window, "devicePixelRatio");
  });
}

function mount(html: string): HTMLCanvasElement {
  const holder = document.createElement("div");
  holder.innerHTML = html;
  document.body.append(holder);
  later(() => holder.remove());
  return holder.querySelector("canvas") as HTMLCanvasElement;
}

function attach(canvas: HTMLCanvasElement, width = 800, height = 600): Drawing {
  const drawing = draw(canvas, { width, height });
  later(() => drawing.destroy());
  return drawing;
}

const sizes = (canvas: HTMLCanvasElement) => ({
  bitmap: [canvas.width, canvas.height],
  shown: [canvas.clientWidth, canvas.clientHeight],
});

describe("the size of the canvas: a canvas without a CSS size", () => {
  const cases: { name: string; html: string; shown: [number, number] }[] = [
    { name: "no attributes", html: "<canvas></canvas>", shown: [300, 150] },
    {
      name: "width and height attributes",
      html: '<canvas width="400" height="300"></canvas>',
      shown: [400, 300],
    },
  ];
  for (const { name, html, shown } of cases) {
    it(`${name}: the sizes settle on a value (device pixel ratio 2)`, async () => {
      pretendRatio(2);
      const canvas = mount(html);
      vi.spyOn(console, "warn").mockImplementation(() => {});
      attach(canvas);
      await frames(6);
      const settled = sizes(canvas);
      await frames(6);
      expect(sizes(canvas)).toEqual(settled);
      expect(settled.shown).toEqual(shown);
      expect(settled.bitmap).toEqual([shown[0] * 2, shown[1] * 2]);
    });

    it(`${name}: destroy() puts the style back`, async () => {
      pretendRatio(2);
      const canvas = mount(html);
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const styleBefore = canvas.getAttribute("style");
      const drawing = attach(canvas);
      await frames(4);
      expect(canvas.style.width).not.toBe("");
      drawing.destroy();
      expect(canvas.getAttribute("style")).toBe(styleBefore);
    });
  }

  it("one at the device pixel ratio 1 is left alone", async () => {
    const canvas = mount('<canvas width="400" height="300"></canvas>');
    vi.spyOn(console, "warn").mockImplementation(() => {});
    attach(canvas);
    await frames(4);
    expect(canvas.style.width).toBe("");
    expect(sizes(canvas)).toEqual({ bitmap: [400, 300], shown: [400, 300] });
  });
});

describe("the size of the canvas: a canvas with a CSS size", () => {
  it("is not touched, and the bitmap follows the shown size", async () => {
    pretendRatio(2);
    const canvas = mount('<canvas style="width:400px;aspect-ratio:800/600"></canvas>');
    attach(canvas);
    await frames(4);
    expect(canvas.style.width).toBe("400px");
    expect(sizes(canvas)).toEqual({ bitmap: [800, 600], shown: [400, 300] });
    canvas.style.width = "200px";
    await frames(4);
    expect(sizes(canvas)).toEqual({ bitmap: [400, 300], shown: [200, 150] });
  });
});

describe("the aspect ratio of the shown canvas", () => {
  it("warns once when it differs from the drawing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const canvas = mount('<canvas style="width:400px;height:150px"></canvas>');
    attach(canvas);
    await frames(4);
    canvas.style.width = "300px";
    await frames(4);
    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0]?.[0]);
    expect(message).toContain("400x150");
    expect(message).toContain("800x600");
    expect(message).toContain("aspect-ratio: 800 / 600");
  });

  it("does not warn when it matches", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const canvas = mount('<canvas style="width:400px;aspect-ratio:800/600"></canvas>');
    attach(canvas);
    await frames(4);
    canvas.style.width = "333px";
    await frames(4);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("a canvas with a border and padding", () => {
  const BORDER = 8;
  const PADDING = 12;
  const CONTENT_WIDTH = 400;
  const CONTENT_HEIGHT = 300;
  const LINE_WIDTH = 24;

  type BoxSizing = "content-box" | "border-box";

  function setup(boxSizing: BoxSizing, padding = PADDING) {
    const extra = 2 * (BORDER + padding);
    const width = boxSizing === "content-box" ? CONTENT_WIDTH : CONTENT_WIDTH + extra;
    const height = boxSizing === "content-box" ? CONTENT_HEIGHT : CONTENT_HEIGHT + extra;
    const canvas = document.createElement("canvas");
    canvas.style.cssText = `position:fixed;left:${LEFT}px;top:${TOP}px;box-sizing:${boxSizing};width:${width}px;height:${height}px;border:${BORDER}px solid #999;padding:${padding}px`;
    document.body.append(canvas);
    canvas.setPointerCapture = () => {};
    const drawing = draw(canvas, {
      width: 800,
      height: 600,
      background: "#ffffff",
      tool: penTool({ strokeStyle: "#e00000", lineWidth: LINE_WIDTH }),
    });
    later(() => {
      drawing.destroy();
      canvas.remove();
    });
    return { canvas, drawing, left: LEFT + BORDER + padding, top: TOP + BORDER + padding };
  }

  function fire(canvas: HTMLCanvasElement, type: string, clientX: number, clientY: number): void {
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType: "mouse",
        button: 0,
        clientX,
        clientY,
      }),
    );
  }

  function tap(canvas: HTMLCanvasElement, clientX: number, clientY: number): void {
    fire(canvas, "pointerdown", clientX, clientY);
    fire(canvas, "pointerup", clientX, clientY);
  }

  /** Where each line the pen tool drew starts: the first two numbers of its path data */
  function startsOf(drawing: Drawing): number[][] {
    return drawing.paths.map((p) =>
      (drawing.get(p)?.d?.match(/-?\d+(\.\d+)?/g) ?? []).slice(0, 2).map(Number),
    );
  }

  function inkAt(canvas: HTMLCanvasElement, x: number, y: number, radius: number): number {
    const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    const k = canvas.width / 800;
    const r = Math.ceil(radius * k);
    const data = ctx.getImageData(Math.round(x * k) - r, Math.round(y * k) - r, 2 * r, 2 * r).data;
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if ((data[i] as number) > 180 && (data[i + 1] as number) < 80) n++;
    }
    return n;
  }

  for (const boxSizing of ["content-box", "border-box"] as const) {
    describe(boxSizing, () => {
      it("pointOf reads 0 and the size at the edges of the content box", async () => {
        const { canvas, drawing, left, top } = setup(boxSizing);
        await frames(3);
        const at = (x: number, y: number) =>
          drawing.pointOf(new MouseEvent("click", { clientX: x, clientY: y }));
        const corners = [
          { p: at(left, top), x: 0, y: 0 },
          { p: at(left + CONTENT_WIDTH, top), x: 800, y: 0 },
          { p: at(left, top + CONTENT_HEIGHT), x: 0, y: 600 },
          { p: at(left + CONTENT_WIDTH, top + CONTENT_HEIGHT), x: 800, y: 600 },
          { p: at(left + CONTENT_WIDTH / 2, top + CONTENT_HEIGHT / 2), x: 400, y: 300 },
        ];
        for (const { p, x, y } of corners) {
          expect(Math.abs(p.x - x)).toBeLessThanOrEqual(0.5);
          expect(Math.abs(p.y - y)).toBeLessThanOrEqual(0.5);
        }
        expect(canvas.width).toBeGreaterThan(0);
      });

      it("a line starts at the point that was pressed, at each edge", async () => {
        const { canvas, drawing, left, top } = setup(boxSizing);
        await frames(3);
        const edges = [
          { cx: left, cy: top, x: 0, y: 0 },
          { cx: left + CONTENT_WIDTH, cy: top, x: 800, y: 0 },
          { cx: left, cy: top + CONTENT_HEIGHT, x: 0, y: 600 },
          { cx: left + CONTENT_WIDTH, cy: top + CONTENT_HEIGHT, x: 800, y: 600 },
        ];
        for (const { cx, cy } of edges) {
          fire(canvas, "pointerdown", cx, cy);
          fire(canvas, "pointermove", cx + 1, cy + 1);
          fire(canvas, "pointerup", cx + 1, cy + 1);
        }
        const starts = startsOf(drawing);
        expect(starts).toHaveLength(4);
        edges.forEach(({ x, y }, i) => {
          expect(Math.abs((starts[i]?.[0] as number) - x)).toBeLessThanOrEqual(0.5);
          expect(Math.abs((starts[i]?.[1] as number) - y)).toBeLessThanOrEqual(0.5);
        });
      });

      it("the ink is right under the pointer", async () => {
        const { canvas, left, top } = setup(boxSizing);
        await frames(3);
        tap(canvas, left + 100, top + 50);
        await frames(3);
        const k = canvas.width / 800;
        const area = Math.PI * (LINE_WIDTH / 2) ** 2 * k * k;
        const under = inkAt(canvas, 200, 100, 20);
        expect(under).toBeGreaterThan(area * 0.7);
        expect(under).toBeLessThan(area * 1.3);
        expect(inkAt(canvas, 100, 100, 20)).toBe(0);
      });

      it("the bitmap is sized to the content box, not the padding box", async () => {
        const { canvas } = setup(boxSizing);
        await frames(3);
        const ratio = Math.min(window.devicePixelRatio || 1, 3);
        expect(canvas.width).toBe(Math.round(CONTENT_WIDTH * ratio));
        expect(canvas.height).toBe(Math.round(CONTENT_HEIGHT * ratio));
      });
    });
  }

  it("the aspect ratio is judged on the content box: no warning when the content box matches the drawing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    setup("content-box", 40);
    await frames(4);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("beforeDraw", () => {
  const CSS_WIDTH = 400;
  const WIDTH = 800;
  const HEIGHT = 600;

  function setup(options: DrawOptions = {}) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = `position:fixed;left:20px;top:30px;width:${CSS_WIDTH}px;height:${(CSS_WIDTH * HEIGHT) / WIDTH}px`;
    document.body.append(canvas);
    later(() => canvas.remove());
    const drawing = draw(canvas, { width: WIDTH, height: HEIGHT, ...options });
    later(() => drawing.destroy());
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const bitmapPerUnit = canvas.width / WIDTH;
    const rgbAt = (x: number, y: number) => [
      ...ctx.getImageData(Math.round(x * bitmapPerUnit), Math.round(y * bitmapPerUnit), 1, 1).data,
    ];
    const boxOf = (rgb: number[]) => {
      const { width, height } = canvas;
      const data = ctx.getImageData(0, 0, width, height).data;
      let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          if (data[i] !== rgb[0] || data[i + 1] !== rgb[1] || data[i + 2] !== rgb[2]) continue;
          left = Math.min(left, x);
          top = Math.min(top, y);
          right = Math.max(right, x + 1);
          bottom = Math.max(bottom, y + 1);
        }
      }
      const cssPx = CSS_WIDTH / width;
      return [left * cssPx, top * cssPx, right * cssPx, bottom * cssPx] as const;
    };
    return { canvas, drawing, rgbAt, boxOf };
  }

  const RED = [255, 0, 0, 255];
  const BLUE = [0, 0, 255, 255];
  const BLACK = [0, 0, 0, 255];

  it("paints over the background and under the shapes", () => {
    const { drawing, rgbAt } = setup({
      background: "#00f",
      beforeDraw(ctx) {
        ctx.fillStyle = "#f00";
        ctx.fillRect(0, 0, 400, 600);
      },
    });
    drawing.add("M100 100h100v100h-100z", { fillStyle: "#000" });
    drawing.redraw();
    expect(rgbAt(300, 300)).toEqual(RED);
    expect(rgbAt(150, 150)).toEqual(BLACK);
    expect(rgbAt(600, 300)).toEqual(BLUE);
  });

  it("gets a context in drawing coordinates, so it stays under the shapes when zoomed", () => {
    let paint = true;
    const { drawing, boxOf } = setup({
      beforeDraw(ctx) {
        if (!paint) return;
        ctx.fillStyle = "#0f0";
        ctx.fillRect(410, 310, 8, 6);
      },
    });
    drawing.zoomAt(4, 400, 300);
    drawing.redraw();
    const painted = boxOf([0, 255, 0]);
    expect(painted[2] - painted[0]).toBeCloseTo((8 * 4 * CSS_WIDTH) / WIDTH, 0);

    paint = false;
    drawing.add("M410 310h8v6h-8z", { fillStyle: "#00f" });
    drawing.redraw();
    const shape = boxOf([0, 0, 255]);
    for (const [i, edge] of shape.entries()) {
      expect(Math.abs(edge - (painted[i] as number))).toBeLessThanOrEqual(1);
    }
  });

  it("is not in toJSON, toSVG or toBlob", async () => {
    const plain = setup({ background: "#00f" }).drawing;
    const { drawing } = setup({
      background: "#00f",
      beforeDraw(ctx) {
        ctx.fillStyle = "#f00";
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
      },
    });
    for (const d of [plain, drawing]) d.add("M100 100h100v100h-100z", { fillStyle: "#000" });
    expect(drawing.toSVG()).toBe(plain.toSVG());
    expect(drawing.toSVG()).not.toContain("f00");
    expect(Object.keys(drawing.toJSON())).toEqual(Object.keys(plain.toJSON()));
    expect(JSON.stringify(drawing)).not.toContain("f00");

    const encoded = stubEncoder();
    await drawing.toBlob();
    expect(encoded[0]?.pixel(600, 300)).toEqual(BLUE);
    expect(encoded[0]?.pixel(150, 150)).toEqual(BLACK);
  });

  it("is in the image when it is passed to toBlob too", async () => {
    const beforeDraw = (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) => {
      ctx.fillStyle = "#f00";
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    };
    const { drawing } = setup({ background: "#00f", beforeDraw });
    drawing.add("M100 100h100v100h-100z", { fillStyle: "#000" });
    const encoded = stubEncoder();
    await drawing.toBlob({ beforeDraw });
    expect(encoded[0]?.pixel(600, 300)).toEqual(RED);
    expect(encoded[0]?.pixel(150, 150)).toEqual(BLACK);
  });

  it("leaves the context as it was, also when it throws", () => {
    let fail = false;
    const { canvas, drawing, rgbAt } = setup({
      beforeDraw(ctx) {
        ctx.fillStyle = "#f00";
        ctx.globalAlpha = 0.5;
        if (fail) throw new Error("boom");
      },
    });
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const style = [ctx.fillStyle, ctx.globalAlpha];
    fail = true;
    expect(() => drawing.redraw()).toThrow("boom");
    expect([ctx.fillStyle, ctx.globalAlpha]).toEqual(style);
    fail = false;
    drawing.add("M100 100h100v100h-100z", { fillStyle: "#000" });
    drawing.redraw();
    expect(rgbAt(150, 150)).toEqual(BLACK);
  });
});
