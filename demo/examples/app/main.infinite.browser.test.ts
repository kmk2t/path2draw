import type { DrawingAppOptions, ExportedFile } from "path2draw/ui";
import { mountDrawingApp } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import {
  drawLine,
  fire,
  forget,
  frame,
  frames,
  KEY,
  key,
  setup,
} from "../../testing/app-main-mount.ts";
import { saveSvgButton } from "../../testing/app-pages.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

type Rgb = [number, number, number];
type Mounted = ReturnType<typeof setup>;

function rgbAt({ canvas }: Mounted, x: number, y: number): Rgb {
  const box = canvas.getBoundingClientRect();
  const scale = canvas.width / box.width;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const { data } = ctx.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1);
  return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0];
}

const rgbOf = (mounted: Mounted, x: number, y: number): Rgb => {
  const { x: left, y: top } = topLeft(mounted);
  const { zoom } = mounted.app.drawing.view;
  return rgbAt(mounted, (x - left) * zoom, (y - top) * zoom);
};

const isWhite = ([r, g, b]: Rgb) => r > 250 && g > 250 && b > 250;

const viewBoxOf = (svg: string): [number, number, number, number] => {
  const match = /viewBox="([^"]+)"/.exec(svg);
  return (match?.[1] ?? "").split(/\s+/).map(Number) as [number, number, number, number];
};

function drawAt(mounted: Mounted, x: number, y: number): void {
  const { app, canvas } = mounted;
  const box = canvas.getBoundingClientRect();
  const around = (dx: number, dy: number) => {
    const from = app.drawing.pointOf({ clientX: box.left, clientY: box.top });
    const to = app.drawing.pointOf({ clientX: box.right, clientY: box.bottom });
    return [(x + dx - from.x) / (to.x - from.x), (y + dy - from.y) / (to.y - from.y)] as [
      number,
      number,
    ];
  };
  fire(canvas, "pointerdown", around(0, 0));
  fire(canvas, "pointermove", around(20, 10));
  fire(canvas, "pointermove", around(40, 40));
  fire(canvas, "pointerup", around(40, 40));
}

async function goTo({ app, canvas }: Mounted, x: number, y: number): Promise<void> {
  const box = canvas.getBoundingClientRect();
  const middle = app.drawing.pointOf({
    clientX: box.left + box.width / 2,
    clientY: box.top + box.height / 2,
  });
  const perPixel = 1 / app.drawing.view.zoom;
  app.drawing.changeCanvas({
    scrollBy: { x: (x - middle.x) / perPixel, y: (y - middle.y) / perPixel },
  });
  await frames();
}

const topLeft = ({ app, canvas }: Mounted) => {
  const box = canvas.getBoundingClientRect();
  return app.drawing.pointOf({ clientX: box.left, clientY: box.top });
};

const bottomRight = ({ app, canvas }: Mounted) => {
  const box = canvas.getBoundingClientRect();
  return app.drawing.pointOf({ clientX: box.right, clientY: box.bottom });
};

const boxOf = ({ part }: Mounted, selector: string) => part(selector)!.getBoundingClientRect();

function clearOf(mounted: Mounted): DOMRect {
  const { left, width } = boxOf(mounted, ".p2d-app-frame");
  const top = boxOf(mounted, ".p2d-app-top").bottom;
  return new DOMRect(left, top, width, boxOf(mounted, ".p2d-app-controls").top - 8 - top);
}

describe("an app without a size is an infinite canvas", () => {
  it("has no size, dots behind the drawing and no scroll bars", async () => {
    const mounted = setup({}, 1000, 600);
    await frames();
    const { app, root, canvas } = mounted;
    expect(app.drawing.width).toBe(Number.POSITIVE_INFINITY);
    expect(app.drawing.height).toBe(Number.POSITIVE_INFINITY);
    expect(root.querySelector(".p2d-scroll")).toBeNull();
    const stage = root.querySelector<HTMLElement>(".p2d-app-stage")!;
    expect(stage.scrollWidth).toBeLessThanOrEqual(stage.clientWidth);
    expect(stage.scrollHeight).toBeLessThanOrEqual(stage.clientHeight);
    // clientWidth is rounded to a whole pixel; the stage can be 591.5 wide
    expect(canvas.getBoundingClientRect().width).toBeCloseTo(
      stage.getBoundingClientRect().width,
      1,
    );
    expect(isWhite(rgbOf(mounted, 96, 96))).toBe(false);
    expect(isWhite(rgbOf(mounted, 48, 48))).toBe(false);
    expect(isWhite(rgbOf(mounted, 60, 60))).toBe(true);
    expect(isWhite(rgbOf(mounted, 100, 100))).toBe(true);
  });

  it("moves the dots with the drawing and spaces them again as the zoom changes", async () => {
    const mounted = setup({}, 1000, 600);
    await frames();
    const { app } = mounted;
    const top = -topLeft(mounted).y;
    app.drawing.changeCanvas({ scrollBy: { x: 12, y: 0 } });
    await frames();
    expect(isWhite(rgbAt(mounted, 24 - 12, top + 24))).toBe(false);
    expect(isWhite(rgbAt(mounted, 24, top + 24))).toBe(true);
    app.drawing.changeCanvas({ reset: true, zoom: 2 });
    await frames();
    const { x, y } = topLeft(mounted);
    const dotX = Math.ceil((x + 6) / 12) * 12;
    const dotY = Math.ceil((y + 6) / 12) * 12;
    expect(isWhite(rgbOf(mounted, dotX, dotY))).toBe(false);
    expect(isWhite(rgbOf(mounted, dotX + 12, dotY + 12))).toBe(false);
    expect(isWhite(rgbOf(mounted, dotX + 6, dotY + 6))).toBe(true);
  });

  it("keeps the dots out of the SVG and the PNG", async () => {
    const files: ExportedFile[] = [];
    const mounted = setup({ onExport: (file) => void files.push(file) }, 1000, 600);
    drawLine(mounted.canvas);
    mounted.button("Save as SVG (sharp at any size)")!.click();
    saveSvgButton(document).click();
    await eventually(() => expect(files).toHaveLength(1));
    const svg = await files[0]!.blob.text();
    expect(svg).not.toContain("circle");
    expect(svg.match(/<path/g)).toHaveLength(1);
  });

  it("zooms down to 10% with the zoom bar", async () => {
    const { app, button, part } = setup({}, 1000, 600);
    await frames();
    const out = button("Zoom out")!;
    for (let i = 0; i < 20; i++) out.click();
    await frames();
    expect(app.drawing.view.zoom).toBeCloseTo(0.1, 6);
    expect(part(".p2d-zoom-level")?.textContent).toBe("10%");
    expect(button("Zoom 10%")).not.toBeNull();
  });

  it("puts the fit button after the plus, in English and in Japanese", () => {
    for (const [lang, name, plus] of [
      ["en", "Show everything", "Zoom in"],
      ["ja", "全体を表示", "拡大"],
    ] as const) {
      const { root, app } = setup({ lang }, 1000, 600);
      const buttons = [...root.querySelectorAll<HTMLButtonElement>(".p2d-zoom button")];
      const names = buttons.map((b) => b.getAttribute("aria-label"));
      expect(names.at(-1)).toBe(name);
      expect(names.at(-2)).toBe(plus);
      app.destroy();
    }
  });

  it("has no fit button on a paper", () => {
    const { root } = setup({ width: 800, height: 600 }, 1000, 600);
    expect(root.querySelectorAll(".p2d-zoom-button")).toHaveLength(3);
  });

  it("shows everything drawn when the fit button is pressed", async () => {
    const mounted = setup({}, 1000, 600);
    await frames();
    const { app, button } = mounted;
    drawAt(mounted, 100, 100);
    await goTo(mounted, 3000, 1800);
    drawAt(mounted, 3000, 1800);
    await goTo(mounted, -1200, 600);
    drawAt(mounted, -1200, 600);
    expect(app.drawing.shapes).toHaveLength(3);
    button("Show everything")!.click();
    await frames();
    const [x, y, width, height] = viewBoxOf(app.drawing.toSVG());
    const from = topLeft(mounted);
    const to = bottomRight(mounted);
    expect(from.x).toBeLessThanOrEqual(x + 1e-6);
    expect(from.y).toBeLessThanOrEqual(y + 1e-6);
    expect(to.x).toBeGreaterThanOrEqual(x + width - 1e-6);
    expect(to.y).toBeGreaterThanOrEqual(y + height - 1e-6);
    expect(app.drawing.view.zoom).toBeLessThan(0.3);
    expect(app.drawing.view.zoom).toBeGreaterThanOrEqual(0.1);
  });

  it("zooms in to a small drawing when the fit button is pressed", async () => {
    const mounted = setup({}, 1000, 600);
    await frames();
    drawAt(mounted, 300, 200);
    mounted.button("Show everything")!.click();
    await frames();
    expect(mounted.app.drawing.view.zoom).toBeGreaterThan(1);
    const [x, y, width, height] = viewBoxOf(mounted.app.drawing.toSVG());
    const from = topLeft(mounted);
    const to = bottomRight(mounted);
    expect(from.x).toBeLessThanOrEqual(x + 1e-6);
    expect(to.x).toBeGreaterThanOrEqual(x + width - 1e-6);
    expect(from.y).toBeLessThanOrEqual(y + 1e-6);
    expect(to.y).toBeGreaterThanOrEqual(y + height - 1e-6);
  });

  it("goes back to the start when the fit button is pressed with nothing drawn", async () => {
    const mounted = setup({}, 1000, 600);
    await frames();
    const start = topLeft(mounted);
    await goTo(mounted, 4000, 4000);
    mounted.app.drawing.changeCanvas({ zoom: 0.5 });
    mounted.button("Show everything")!.click();
    await frames();
    expect(mounted.app.drawing.view.zoom).toBe(1);
    expect(topLeft(mounted).x).toBeCloseTo(start.x, 3);
    expect(topLeft(mounted).y).toBeCloseTo(start.y, 3);
  });

  it("downloads the size of what is drawn: the SVG, and the PNG at twice the pixels", async () => {
    const files: ExportedFile[] = [];
    const mounted = setup({ onExport: (file) => void files.push(file) }, 1000, 600);
    await frames();
    drawAt(mounted, -300, 50);
    await goTo(mounted, 1500, 900);
    drawAt(mounted, 1500, 900);
    mounted.button("Save as SVG (sharp at any size)")!.click();
    saveSvgButton(document).click();
    await eventually(() => expect(files).toHaveLength(1));
    await eventually(() => expect(mounted.button("Save as PNG image")!.disabled).toBe(false));
    mounted.button("Save as PNG image")!.click();
    await eventually(() => expect(files).toHaveLength(2));
    const [, , width, height] = viewBoxOf(await files[0]!.blob.text());
    expect(width).toBeGreaterThan(1800);
    expect(height).toBeGreaterThan(900);
    expect(width).toBeLessThan(2100);
    expect(height).toBeLessThan(1100);
    const picture = await createImageBitmap(files[1]!.blob);
    expect([picture.width, picture.height]).toEqual([width * 2, height * 2]);
  });

  it("scrolls up and down with PageUp and PageDown and goes back to the start with Home", async () => {
    const mounted = setup({}, 1000, 600);
    await frames();
    const { root, app } = mounted;
    root.focus();
    const { height } = clearOf(mounted);
    const start = topLeft(mounted);
    expect(key(root, { key: "PageDown" }).defaultPrevented).toBe(true);
    await frames();
    expect(topLeft(mounted).y - start.y).toBeCloseTo(height * 0.9, 0);
    expect(topLeft(mounted).x).toBeCloseTo(start.x, 3);
    key(root, { key: "PageDown" });
    key(root, { key: "PageUp" });
    key(root, { key: "PageUp" });
    key(root, { key: "PageUp" });
    await frames();
    expect(topLeft(mounted).y - start.y).toBeCloseTo(-height * 0.9, 0);
    key(root, { key: "ArrowRight" });
    await frames();
    expect(topLeft(mounted).x).toBeGreaterThan(start.x);
    app.drawing.changeCanvas({ zoom: 0.4 });
    expect(key(root, { key: "Home" }).defaultPrevented).toBe(true);
    await frames();
    expect(app.drawing.view.zoom).toBe(1);
    expect(topLeft(mounted).x).toBeCloseTo(start.x, 3);
    expect(topLeft(mounted).y).toBeCloseTo(start.y, 3);
  });

  it("uses the zoom buttons and the fit button with the keyboard only", async () => {
    const mounted = setup({}, 1000, 600);
    await frames();
    drawAt(mounted, 100, 100);
    const { app, button, part } = mounted;
    const zoom = () => app.drawing.view.zoom;
    part(".p2d-zoom-level")!.focus();
    await userEvent.keyboard("{Enter}");
    await eventually(() => expect(document.activeElement).toBe(button("Zoom out")));
    await userEvent.keyboard("{Enter}");
    expect(zoom()).toBeCloseTo(0.8, 6);
    button("Back to 100%")!.focus();
    await userEvent.keyboard("{Enter}");
    expect(zoom()).toBe(1);
    button("Zoom in")!.focus();
    await userEvent.keyboard("{Enter}");
    expect(zoom()).toBeCloseTo(1.25, 6);
    button("Show everything")!.focus();
    await userEvent.keyboard("{Enter}");
    expect(zoom()).toBeGreaterThan(1.25);
  });

  it("moves a selected shape by a step that follows the zoom", async () => {
    const mounted = setup({}, 1000, 600);
    await frames();
    const { app, root } = mounted;
    drawAt(mounted, 100, 100);
    app.drawing.select([app.drawing.shapes[0]!.id]);
    const left = () => app.drawing.selection.bounds!.x;
    const before = left();
    root.focus();
    key(root, { key: "ArrowRight" });
    expect(left() - before).toBeCloseTo(1, 6);
    app.drawing.changeCanvas({ zoom: 0.1 });
    const zoomedOut = left();
    key(root, { key: "ArrowRight" });
    expect(left() - zoomedOut).toBeGreaterThan(4);
    app.drawing.changeCanvas({ zoom: 4 });
    const zoomedIn = left();
    key(root, { key: "ArrowRight" });
    expect(left() - zoomedIn).toBeLessThan(0.5);
  });

  it("draws the thumbnails of the layers from the box around what is drawn", async () => {
    const mounted = setup({}, 1200, 600);
    await frames();
    drawAt(mounted, 100, 100);
    await goTo(mounted, 5000, 100);
    drawAt(mounted, 5000, 100);
    await frames();
    await goTo(mounted, 100, 5000);
    drawAt(mounted, 100, 5000);
    await frames();
    const papers: number[] = [];
    for (const thumb of mounted.root.querySelectorAll<HTMLCanvasElement>(".p2d-layer-thumb")) {
      const ctx = thumb.getContext("2d") as CanvasRenderingContext2D;
      const pixels = ctx.getImageData(0, 0, thumb.width, thumb.height).data;
      let dark = 0;
      let paper = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if ((pixels[i] ?? 255) < 120) dark++;
        if ((pixels[i + 3] ?? 0) > 0) paper++;
      }
      expect(dark).toBeGreaterThan(0);
      papers.push(paper);
    }
    expect(new Set(papers).size).toBe(1);
    expect(mounted.root.querySelectorAll(".p2d-layer-thumb")).toHaveLength(3);
  });

  it("keeps the wheel that moves the view with zoom: false, as it has no scroll bars", async () => {
    const { app, canvas, root } = setup({ zoom: false }, 1000, 600);
    await frames();
    expect(root.querySelector(".p2d-zoom")).toBeNull();
    const before = app.drawing.pointOf({ clientX: 100, clientY: 100 });
    const box = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new WheelEvent("wheel", {
        deltaY: 200,
        clientX: box.left + 100,
        clientY: box.top + 100,
        bubbles: true,
        cancelable: true,
      }),
    );
    await frames();
    expect(app.drawing.pointOf({ clientX: 100, clientY: 100 }).y).not.toBe(before.y);
  });

  it("is a RangeError to give it a fit or a scrollBeyond", () => {
    const options = (extra: DrawingAppOptions) => () => {
      const container = frame(800, 600);
      const app = mountDrawingApp(container, extra);
      later(() => app.destroy());
    };
    expect(options({ fit: "width" })).toThrow(RangeError);
    expect(options({ fit: "contain" })).toThrow(RangeError);
    expect(options({ scrollBeyond: { width: 800, height: 600 } })).toThrow(RangeError);
    expect(document.querySelectorAll(".p2d-app")).toHaveLength(0);
  });

  for (const theme of ["light", "dark"] as const) {
    for (const lang of ["en", "ja"] as const) {
      it(`has no axe violation, ${theme}, ${lang}`, async () => {
        const { app, root } = setup({ theme, lang }, 1000, 600);
        await frames();
        expect(await axeViolations(root)).toEqual([]);
        const mounted = setup({ theme, lang }, 390, 700);
        drawLine(mounted.canvas);
        expect(await axeViolations(mounted.root)).toEqual([]);
        app.destroy();
      });
    }
  }
});

describe("what keeps its paper", () => {
  const SHEET = { width: 640, height: 480 };

  it("is a sheet with a width and a height, with only one of them, and with a picture", async () => {
    const sized = setup({ width: 800, height: 600 }, 1000, 600);
    expect(sized.app.drawing.width).toBe(800);
    expect(sized.root.querySelectorAll(".p2d-zoom-button")).toHaveLength(3);
    const half = setup({ width: 800 }, 1000, 600);
    expect(half.app.drawing.width).toBe(800);
    expect(Number.isFinite(half.app.drawing.height)).toBe(true);
    const picture = document.createElement("canvas");
    picture.width = 300;
    picture.height = 200;
    const pictured = setup({ backgroundImage: picture }, 1000, 600);
    expect([pictured.app.drawing.width, pictured.app.drawing.height]).toEqual([300, 200]);
  });

  it("opens a drawing saved with a size as a sheet, in an app without a size", async () => {
    forget();
    const saved = setup({ storageKey: KEY, ...SHEET });
    drawLine(saved.canvas);
    saved.app.destroy();
    const { app, root } = setup({ storageKey: KEY });
    await frames();
    expect([app.drawing.width, app.drawing.height]).toEqual([640, 480]);
    expect(app.drawing.shapes).toHaveLength(1);
    expect(root.querySelectorAll(".p2d-zoom-button")).toHaveLength(3);
  });

  it("opens data with a size as a sheet, in an app without a size", () => {
    const first = setup({ ...SHEET });
    drawLine(first.canvas);
    const data = first.app.drawing.toJSON();
    const { app } = setup({ data });
    expect([app.drawing.width, app.drawing.height]).toEqual([640, 480]);
    expect(app.drawing.shapes).toHaveLength(1);
  });
});

describe("what was saved by an infinite canvas", () => {
  async function savedInfinite() {
    const first = setup({}, 1000, 600);
    await frames();
    drawAt(first, -400, 300);
    drawAt(first, 900, 500);
    const data = first.app.drawing.toJSON();
    first.app.destroy();
    return data;
  }

  it("opens as data, in an app without a size and in an app with one", async () => {
    const data = await savedInfinite();
    expect(data).toMatchObject({ infinite: true });
    const bare = setup({ data }, 1000, 600);
    await frames();
    expect(bare.app.drawing.width).toBe(Number.POSITIVE_INFINITY);
    expect(bare.app.drawing.shapes).toHaveLength(2);
    expect(topLeft(bare).x).toBeLessThan(-300);
    const sized = setup({ data, width: 800, height: 600 }, 1000, 600);
    expect(sized.app.drawing.width).toBe(Number.POSITIVE_INFINITY);
    expect(sized.app.drawing.shapes).toHaveLength(2);
  });

  it("opens with a size, a fit and a scrollBeyond given, as the paper options have no say over it", async () => {
    const data = await savedInfinite();
    const paper = { width: 800, height: 600 };
    for (const extra of [{ fit: "width" as const }, { scrollBeyond: paper }]) {
      const { app, root } = setup({ data, ...paper, ...extra }, 1000, 600);
      await frames();
      expect(app.drawing.width).toBe(Number.POSITIVE_INFINITY);
      expect(root.querySelector(".p2d-scroll")).toBeNull();
    }
  });

  it("is on a white background with a backgroundImage, as the image is not shown", async () => {
    const data = await savedInfinite();
    const image = document.createElement("canvas");
    image.width = 40;
    image.height = 30;
    const mounted = setup({ data, backgroundImage: image }, 1000, 600);
    expect(mounted.app.drawing.width).toBe(Number.POSITIVE_INFINITY);
    expect(mounted.app.drawing.toSVG()).toMatch(/fill="#fff/i);
  });

  it("opens from the storageKey, with its shapes and the zoom bar of an infinite canvas", async () => {
    forget();
    const first = setup({ storageKey: KEY }, 1000, 600);
    await frames();
    drawAt(first, -400, 300);
    first.app.destroy();
    await eventually(() => expect(localStorage.getItem(KEY)).not.toBeNull());
    const { app, root } = setup({ storageKey: KEY }, 1000, 600);
    await frames();
    expect(app.drawing.width).toBe(Number.POSITIVE_INFINITY);
    expect(app.drawing.shapes).toHaveLength(1);
    expect(root.querySelectorAll(".p2d-zoom-button")).toHaveLength(4);
    expect(root.querySelector(".p2d-scroll")).toBeNull();
  });
});

describe('PageUp, PageDown and Home with shortcuts: "window"', () => {
  it("are left to the page until the app has the focus", async () => {
    const mounted = setup({ shortcuts: "window" }, 1000, 600);
    await frames();
    const { root, canvas } = mounted;
    const start = topLeft(mounted);
    for (const name of ["PageDown", "PageUp", "Home"]) {
      expect(key(document.body, { key: name }).defaultPrevented).toBe(false);
    }
    expect(topLeft(mounted)).toEqual(start);
    for (const target of [root, canvas]) {
      expect(key(target, { key: "PageDown" }).defaultPrevented).toBe(true);
    }
  });
});
// 時間を測るための一時的な行
