import { type DrawingAppOptions, type ExportedFile, mountDrawingApp } from "path2draw/ui";
import { describe, expect, it, vi } from "vitest";
import { key } from "../../testing/app-main-mount.ts";
import { type Encoded, stubEncoder } from "../../testing/encoder.ts";
import { paperBox } from "../../testing/paper.ts";
import { nodesOf } from "../../testing/pixels.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

describe("mountDrawingApp with backgroundImage", () => {
  const WIDTH = 1440;
  const HEIGHT = 900;
  const CELL = 90;
  const WHITE = [255, 255, 255, 255];
  const BEND = [576, 270] as const;

  const cellColor = (x: number, y: number) => [
    Math.floor(x / CELL) * 15,
    Math.floor(y / CELL) * 25,
    200,
    255,
  ];

  function picture(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    for (let y = 0; y < HEIGHT; y += CELL) {
      for (let x = 0; x < WIDTH; x += CELL) {
        const [r, g, b] = cellColor(x, y);
        ctx.fillStyle = `rgb(${r} ${g} ${b})`;
        ctx.fillRect(x, y, CELL, CELL);
      }
    }
    ctx.clearRect(0, 0, CELL, CELL);
    return canvas;
  }

  async function loadedImage(): Promise<HTMLImageElement> {
    const image = new Image();
    image.src = picture().toDataURL();
    await image.decode();
    return image;
  }

  function frame(): HTMLElement {
    const element = document.createElement("div");
    element.style.cssText = "position:fixed;left:0;top:0;width:1000px;height:600px";
    document.body.append(element);
    later(() => element.remove());
    return element;
  }

  async function setup(options: DrawingAppOptions) {
    const container = frame();
    const app = mountDrawingApp(container, options);
    later(() => app.destroy());
    const { drawing } = app;
    const canvas = container.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
    canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const box = () => canvas.getBoundingClientRect();
    const clientOf = (x: number, y: number) => {
      const b = paperBox(canvas);
      return {
        clientX: b.left + (x * b.width) / drawing.width,
        clientY: b.top + (y * b.height) / drawing.height,
      };
    };
    const pixelAt = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
      const b = box();
      const k = canvas.width / b.width;
      const x = Math.floor((clientX - b.left) * k);
      const y = Math.floor((clientY - b.top) * k);
      return [...ctx.getImageData(x, y, 1, 1).data];
    };
    const fire = (type: string, x: number, y: number) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          ...clientOf(x, y),
        }),
      );
    const drawLine = () => {
      fire("pointerdown", 300, 180);
      fire("pointermove", ...BEND);
      fire("pointermove", 860, 540);
      fire("pointerup", 860, 540);
    };
    const button = (name: string) =>
      [...container.querySelectorAll<HTMLButtonElement>(".p2d-export button")].find(
        (b) => (b.getAttribute("aria-label") ?? b.textContent) === name,
      )!;
    await eventually(() =>
      expect(pixelAt(clientOf(drawing.width * 0.8, drawing.height * 0.8))[3]).toBe(255),
    );
    return { container, app, drawing, canvas, clientOf, pixelAt, drawLine, button };
  }

  const isLine = ([r, g, b]: number[]) =>
    (r as number) < 80 && (g as number) < 80 && (b as number) < 80;

  function thePng(encoded: Encoded[], blob: Blob | undefined) {
    expect(encoded).toHaveLength(1);
    const [given] = encoded as [Encoded];
    expect(given.type ?? "image/png").toBe("image/png");
    expect(blob).toBe(given.blob);
    return {
      width: given.raster.width,
      height: given.raster.height,
      at: (x: number, y: number) => given.pixel(x, y),
    };
  }

  it("is the size of the picture, with no background in the SVG and no hint", async () => {
    const { drawing, container, drawLine } = await setup({ backgroundImage: await loadedImage() });
    expect([drawing.width, drawing.height]).toEqual([WIDTH, HEIGHT]);
    expect(container.querySelector<HTMLElement>(".p2d-app-hint")?.hidden).toBe(true);
    drawLine();
    expect(drawing.shapes).toHaveLength(1);
    expect(drawing.toSVG()).not.toContain("<rect");
    expect(JSON.stringify(drawing)).not.toContain("#fff");
  });

  it("shows the picture on white, as large as the drawing", async () => {
    const { clientOf, pixelAt } = await setup({ backgroundImage: await loadedImage() });
    expect(pixelAt(clientOf(45, 45))).toEqual(WHITE);
    for (const [x, y] of [
      [135, 45],
      [1395, 855],
      [675, 405],
    ] as const) {
      expect(pixelAt(clientOf(x, y)), `${x}, ${y}`).toEqual(cellColor(x, y));
    }
  });

  it("keeps the picture under the lines when zoomed 2 times", async () => {
    const { drawing, clientOf, pixelAt, drawLine } = await setup({
      backgroundImage: await loadedImage(),
      lineWidth: 12,
    });
    drawLine();
    drawing.redraw();
    const middle = clientOf(...BEND);
    expect(isLine(pixelAt(middle))).toBe(true);
    const cellsOffTheLineInTheZoomedView = [
      [405, 315],
      [585, 225],
      [765, 225],
      [765, 315],
      [495, 405],
      [675, 495],
    ] as const;
    const placesAtZoomOne = cellsOffTheLineInTheZoomedView.map(([x, y]) => clientOf(x, y));
    const seen = placesAtZoomOne.map(pixelAt);
    expect(seen).toEqual(cellsOffTheLineInTheZoomedView.map(([x, y]) => cellColor(x, y)));

    drawing.changeCanvas({ zoom: 2, at: { x: BEND[0], y: BEND[1] } });
    drawing.redraw();
    expect(drawing.view.zoom).toBe(2);
    expect(isLine(pixelAt(middle))).toBe(true);
    const zoomed = placesAtZoomOne.map((at) =>
      pixelAt({
        clientX: middle.clientX + 2 * (at.clientX - middle.clientX),
        clientY: middle.clientY + 2 * (at.clientY - middle.clientY),
      }),
    );
    expect(zoomed).toEqual(seen);
  });

  it("exports a PNG of white, the picture and the lines, one pixel per unit, and an SVG of the lines", async () => {
    const files: ExportedFile[] = [];
    const { drawing, drawLine, button } = await setup({
      backgroundImage: await loadedImage(),
      lineWidth: 12,
      onExport: (file) => {
        files.push(file);
      },
    });
    drawLine();

    const encoded = stubEncoder();
    button("Save as PNG image").click();
    await eventually(() => expect(files).toHaveLength(1));
    const png = thePng(encoded, files[0]?.blob);
    expect([png.width, png.height]).toEqual([WIDTH, HEIGHT]);
    expect(png.at(45, 45)).toEqual(WHITE);
    expect(png.at(1395, 855)).toEqual(cellColor(1395, 855));
    expect(png.at(135, 765)).toEqual(cellColor(135, 765));
    expect(isLine(png.at(...BEND))).toBe(true);

    button("Save as SVG (sharp at any size)").click();
    await eventually(() => expect(files).toHaveLength(2));
    const svg = await files[1]!.blob.text();
    expect(svg).toBe(drawing.toSVG({ precision: 2 }));
    expect(svg).not.toMatch(/<rect|<image/);
  });

  it("stacks the PNG as the canvas does when background is given too: the background, white, the picture and the lines", async () => {
    const files: ExportedFile[] = [];
    const { clientOf, pixelAt, drawLine, button } = await setup({
      backgroundImage: await loadedImage(),
      background: "#fe0",
      lineWidth: 12,
      onExport: (file) => {
        files.push(file);
      },
    });
    drawLine();

    const encoded = stubEncoder();
    button("Save as PNG image").click();
    await eventually(() => expect(files).toHaveLength(1));
    const png = thePng(encoded, files[0]?.blob);
    expect([png.width, png.height]).toEqual([WIDTH, HEIGHT]);
    expect(png.at(45, 45)).toEqual(WHITE);
    expect(png.at(1395, 855)).toEqual(cellColor(1395, 855));
    expect(png.at(135, 765)).toEqual(cellColor(135, 765));
    expect(isLine(png.at(...BEND))).toBe(true);
    for (const [x, y] of [
      [45, 45],
      [1395, 855],
      [135, 765],
    ] as const) {
      expect(png.at(x, y), `${x}, ${y}`).toEqual(pixelAt(clientOf(x, y)));
    }
  });

  it("stretches the picture to the width and the height it is given; one of them keeps its aspect ratio", async () => {
    const image = await loadedImage();
    const both = await setup({ backgroundImage: image, width: 400, height: 400 });
    expect([both.drawing.width, both.drawing.height]).toEqual([400, 400]);
    expect(both.pixelAt(both.clientOf(395, 395))).toEqual(cellColor(WIDTH - 1, HEIGHT - 1));
    const one = await setup({ backgroundImage: image, width: 720 });
    expect([one.drawing.width, one.drawing.height]).toEqual([720, 450]);
  });

  it("draws the picture as large as a drawing from data, and uses the background it is given", async () => {
    const image = await loadedImage();
    const plain = await setup({ width: 800, height: 600 });
    plain.drawLine();
    const data = plain.drawing.toJSON();
    const { drawing, clientOf, pixelAt } = await setup({ backgroundImage: image, data });
    expect([drawing.width, drawing.height]).toEqual([800, 600]);
    expect(pixelAt(clientOf(795, 595))).toEqual(cellColor(WIDTH - 1, HEIGHT - 1));

    const colored = await setup({ backgroundImage: image, background: "#fe0" });
    colored.drawLine();
    expect(colored.drawing.toSVG()).toContain("#fe0");
    expect(colored.pixelAt(colored.clientOf(45, 45))).toEqual(WHITE);
  });

  it("throws a TypeError for a picture that has not loaded, and adds nothing", async () => {
    const container = frame();
    expect(() => mountDrawingApp(container, { backgroundImage: new Image() })).toThrow(
      /backgroundImage has not loaded.*await img\.decode\(\)/,
    );
    const broken = new Image();
    const failed = new Promise((resolve) => {
      broken.onerror = resolve;
    });
    broken.src = "data:image/png;base64,AAAA";
    await failed;
    expect(() => mountDrawingApp(container, { backgroundImage: broken })).toThrow(TypeError);
    expect(container.childElementCount).toBe(0);
  });

  it("takes an ImageBitmap and a canvas", async () => {
    const bitmap = await createImageBitmap(picture());
    const a = await setup({ backgroundImage: bitmap });
    expect([a.drawing.width, a.drawing.height]).toEqual([WIDTH, HEIGHT]);
    expect(a.pixelAt(a.clientOf(1395, 855))).toEqual(cellColor(1395, 855));
    const b = await setup({ backgroundImage: picture() });
    expect([b.drawing.width, b.drawing.height]).toEqual([WIDTH, HEIGHT]);
  });
});

describe("mountDrawingApp with fit", () => {
  const TALL = { width: 1280, height: 5000 };
  const CELL = 160;

  const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  async function setup(options: DrawingAppOptions, width = 1200, height = 800) {
    const container = document.createElement("div");
    container.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px`;
    document.body.append(container);
    later(() => container.remove());
    const app = mountDrawingApp(container, options);
    later(() => app.destroy());
    const { drawing } = app;
    const root = container.querySelector<HTMLElement>(".p2d-app")!;
    const stage = container.querySelector<HTMLElement>(".p2d-app-stage")!;
    const canvas = container.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
    const bar = () => container.querySelector<HTMLElement>(".p2d-scroll");
    const box = () => canvas.getBoundingClientRect();
    const paper = () => paperBox(canvas);
    const pointAt = (clientX: number, clientY: number) => {
      const { x, y } = drawing.pointOf({ clientX, clientY } as MouseEvent);
      return { x, y };
    };
    const shown = () => {
      const b = box();
      const topLeft = pointAt(b.left, b.top);
      const units = (pointAt(b.left, b.top + 100).y - topLeft.y) / 100;
      return { ...topLeft, units, bottom: pointAt(b.left, b.bottom).y };
    };
    const clientOf = (x: number, y: number) => {
      const b = box();
      const view = shown();
      return {
        clientX: b.left + (x - view.x) / view.units,
        clientY: b.top + (y - view.y) / view.units,
      };
    };
    const fire = (
      type: string,
      at: { clientX: number; clientY: number },
      target: Element = canvas,
    ) =>
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          ...at,
        }),
      );
    const drawThrough = (...points: [number, number][]) => {
      const [first, ...rest] = points.map(([x, y]) => clientOf(x, y));
      fire("pointerdown", first!);
      for (const at of rest) fire("pointermove", at);
      fire("pointerup", rest.at(-1) ?? first!);
      const { shapes } = drawing.toJSON() as unknown as {
        shapes: Record<string, { d?: string; z: string }>;
      };
      const last = Object.values(shapes)
        .sort((a, b) => (a.z < b.z ? -1 : 1))
        .at(-1);
      return nodesOf(last?.d);
    };
    await frames();
    return {
      container,
      app,
      drawing,
      root,
      stage,
      canvas,
      bar,
      box,
      paper,
      shown,
      clientOf,
      fire,
      drawThrough,
      pointAt,
    };
  }

  function tallPicture(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = TALL.width;
    canvas.height = TALL.height;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    for (let y = 0; y < TALL.height; y += CELL) {
      for (let x = 0; x < TALL.width; x += CELL) {
        const [r, g, b] = cellColor(x, y);
        ctx.fillStyle = `rgb(${r} ${g} ${b})`;
        ctx.fillRect(x, y, CELL, CELL);
      }
    }
    return canvas;
  }

  const cellColor = (x: number, y: number) => [
    Math.floor(x / CELL) * 30,
    Math.floor(y / CELL) * 8,
    200,
    255,
  ];

  describe('mountDrawingApp with fit: "auto"', () => {
    it("fits the width of a tall drawing, as wide as the room up to 1 CSS pixel per unit, with a scroll bar", async () => {
      const warn = vi.spyOn(console, "warn");
      later(() => warn.mockRestore());
      const { stage, box, paper, bar } = await setup({ ...TALL, fit: "auto" });
      expect(stage.dataset.p2dFit).toBe("width");
      const room = stage.getBoundingClientRect();
      expect(paper().width).toBeGreaterThanOrEqual(room.width * 0.9);
      expect(paper().width).toBeLessThanOrEqual(TALL.width);
      expect(paper().top).toBeCloseTo(room.top, 0);
      expect(paper().bottom).toBeGreaterThan(room.bottom);
      expect(box().height).toBeCloseTo(room.height, 0);
      expect(bar()?.hidden).toBe(false);
      expect(warn).not.toHaveBeenCalled();
    });

    it("is not wider than the drawing in CSS pixels, and sits in the middle", async () => {
      const { paper, stage } = await setup({ width: 400, height: 3000, fit: "auto" });
      const room = stage.getBoundingClientRect();
      expect(paper().width).toBeCloseTo(400, 0);
      expect(paper().left - room.left).toBeCloseTo(room.right - paper().right, 0);
    });

    it("scrolls with the wheel, and a line drawn at the bottom of the view is near the bottom of the drawing", async () => {
      const { canvas, box, shown, drawThrough } = await setup({ ...TALL, fit: "auto" });
      const wheel = new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        clientX: box().left + 100,
        clientY: box().top + 100,
        deltaY: 100_000,
      });
      canvas.dispatchEvent(wheel);
      expect(wheel.defaultPrevented).toBe(true);
      const { bottom } = shown();
      expect(bottom).toBeCloseTo(TALL.height, 0);
      const points = drawThrough([200, bottom - 100], [400, bottom - 150], [600, bottom - 120]);
      expect(points[1]).toBeGreaterThan(4000);
    });

    it("scrolls with PageDown, End, PageUp and Home, and leaves them to the page when there is nothing to scroll", async () => {
      const { root, shown, box } = await setup({ ...TALL, fit: "auto" });
      const key = (name: string) => {
        const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
        root.dispatchEvent(event);
        return event.defaultPrevented;
      };
      const page = 0.9 * box().height * shown().units;
      expect(key("PageDown")).toBe(true);
      expect(shown().y).toBeCloseTo(page, 0);
      expect(key("End")).toBe(true);
      expect(shown().bottom).toBeCloseTo(TALL.height, 0);
      expect(key("End")).toBe(false);
      expect(key("PageUp")).toBe(true);
      expect(shown().bottom).toBeCloseTo(TALL.height - page, 0);
      expect(key("Home")).toBe(true);
      expect(shown().y).toBeCloseTo(0, 6);
      expect(key("PageUp")).toBe(false);
    });

    it("scrolls when the thumb of the scroll bar is dragged, and when the bar is pressed", async () => {
      const { bar, shown, fire } = await setup({ ...TALL, fit: "auto" });
      const element = bar()!;
      const thumb = element.querySelector<HTMLElement>(".p2d-scroll-thumb")!;
      const t = thumb.getBoundingClientRect();
      const track = element.getBoundingClientRect();
      expect(t.top).toBeCloseTo(track.top, 0);
      expect(t.height / track.height).toBeCloseTo((shown().bottom - shown().y) / TALL.height, 1);
      const grab = { clientX: t.left + t.width / 2, clientY: t.top + 5 };
      fire("pointerdown", grab, element);
      fire("pointermove", { ...grab, clientY: grab.clientY + 100 }, element);
      fire("pointerup", { ...grab, clientY: grab.clientY + 100 }, element);
      const free = track.height - t.height;
      expect(shown().y).toBeCloseTo((100 / free) * (TALL.height - (shown().bottom - shown().y)), 0);
      expect(thumb.getBoundingClientRect().top - track.top).toBeCloseTo(100, 0);
      const end = { clientX: grab.clientX, clientY: track.bottom - 2 };
      fire("pointerdown", end, element);
      fire("pointerup", end, element);
      expect(shown().bottom).toBeCloseTo(TALL.height, 0);
    });

    it("shows a drawing that fits as before: the whole of it, with no scroll bar", async () => {
      const { stage, paper, bar } = await setup({ width: 1280, height: 960, fit: "auto" });
      expect(stage.dataset.p2dFit).toBe("contain");
      const room = stage.getBoundingClientRect();
      expect(paper().width / paper().height).toBeCloseTo(1280 / 960, 2);
      expect(paper().left).toBeGreaterThanOrEqual(room.left - 0.5);
      expect(paper().right).toBeLessThanOrEqual(room.right + 0.5);
      expect(paper().top).toBeGreaterThanOrEqual(room.top - 0.5);
      expect(paper().bottom).toBeLessThanOrEqual(room.bottom + 0.5);
      expect(bar()?.hidden).toBe(true);
    });

    it("leaves PageDown and End to the page while it shows the whole drawing, also zoomed in", async () => {
      const { drawing, root } = await setup({ width: 1280, height: 960, fit: "auto" });
      drawing.changeCanvas({ zoom: 2 });
      for (const key of ["PageDown", "End"]) {
        const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
        root.dispatchEvent(event);
        expect(event.defaultPrevented, key).toBe(false);
      }
    });

    it("chooses again when the room changes size, and keeps the drawing and Undo", async () => {
      const { container, stage, drawing, drawThrough } = await setup({ ...TALL, fit: "auto" });
      expect(stage.dataset.p2dFit).toBe("width");
      drawThrough([200, 200], [400, 300]);
      container.style.width = "260px";
      container.style.height = "900px";
      await frames();
      expect(stage.dataset.p2dFit).toBe("contain");
      expect(drawing.shapes).toHaveLength(1);
      drawThrough([600, 3000], [800, 3500]);
      container.style.width = "1200px";
      container.style.height = "800px";
      await frames();
      expect(stage.dataset.p2dFit).toBe("width");
      expect(drawing.shapes).toHaveLength(2);
      drawing.undo();
      drawing.undo();
      expect(drawing.shapes).toHaveLength(0);
      drawing.redo();
      expect(drawing.shapes).toHaveLength(1);
    });

    it("passes axe", async () => {
      const { root } = await setup({ ...TALL, fit: "auto" });
      expect(await axeViolations(root)).toEqual([]);
    });
  });

  describe("mountDrawingApp with scrollBeyond", () => {
    const scrollBeyond = { width: 800, height: 600 };

    async function withRoom(width: number, height: number) {
      const room = await setup({ width, height, scrollBeyond });
      room.stage.style.width = "600px";
      room.stage.style.height = "400px";
      await frames();
      const vertical = room.stage.querySelector<HTMLElement>('.p2d-scroll[data-axis="y"]')!;
      const horizontal = room.stage.querySelector<HTMLElement>('.p2d-scroll[data-axis="x"]')!;
      return { ...room, vertical, horizontal };
    }

    it("contains a drawing the size of the reference without showing either scroll bar", async () => {
      const { stage, canvas, paper, vertical, horizontal } = await withRoom(800, 600);
      expect(stage.dataset.p2dFit).toBe("contain");
      // The paper has 33px at its sides and none above or under it, so the room is shortened by the strip that holds the zoom bar
      const shown = canvas.getBoundingClientRect().height;
      expect(400 - shown).toBeGreaterThan(0);
      expect(400 - shown).toBeLessThanOrEqual(54);
      expect(paper().width).toBeCloseTo(shown * (800 / 600), 0);
      expect(paper().height).toBeCloseTo(shown, 0);
      expect(vertical.hidden).toBe(true);
      expect(horizontal.hidden).toBe(true);
    });

    it("fills the room at 100% and pans when either thumb is dragged", async () => {
      const { drawing, stage, canvas, box, paper, shown, vertical, horizontal, fire } =
        await withRoom(1600, 1200);
      expect(stage.dataset.p2dFit).toBe("scroll");
      expect(drawing.view.fit).toEqual({ width: expect.closeTo(900, 6) });
      expect(box().width).toBeCloseTo(600, 0);
      expect(box().height).toBeCloseTo(400, 0);
      expect(paper().width).toBeCloseTo(1600 * (400 / 600), 0);
      expect(paper().height).toBeCloseTo(1200 * (400 / 600), 0);
      expect(stage.querySelector(".p2d-zoom-button[data-zoom]")?.getAttribute("data-zoom")).toBe(
        "100%",
      );

      for (const [bar, dx, dy] of [
        [vertical, 0, 40],
        [horizontal, 40, 0],
      ] as const) {
        expect(bar.hidden).toBe(false);
        const thumb = bar.firstElementChild!.getBoundingClientRect();
        const grab = { clientX: thumb.left + 5, clientY: thumb.top + 5 };
        const move = { clientX: grab.clientX + dx, clientY: grab.clientY + dy };
        fire("pointerdown", grab, bar);
        fire("pointermove", move, bar);
        fire("pointerup", move, bar);
      }
      expect(shown().x).toBeGreaterThan(0);
      expect(shown().y).toBeGreaterThan(0);
      canvas.focus();
      expect(document.activeElement).toBe(canvas);
      expect(key(canvas, { key: "ArrowLeft" }).defaultPrevented).toBe(true);
      expect(key(canvas, { key: "End" }).defaultPrevented).toBe(true);
      expect(shown().bottom).toBeCloseTo(drawing.height, 0);
    });

    it("shows only the vertical scroll bar when the drawing's width fits", async () => {
      const { paper, stage, vertical, horizontal } = await withRoom(800, 2400);
      expect(stage.dataset.p2dFit).toBe("scroll");
      const room = stage.getBoundingClientRect();
      expect(paper().width).toBeCloseTo(800 * (400 / 600), 0);
      expect(paper().left - room.left).toBeCloseTo(room.right - paper().right, 0);
      expect(paper().top).toBeCloseTo(room.top, 0);
      expect(paper().height).toBeCloseTo(2400 * (400 / 600), 0);
      expect(vertical.hidden).toBe(false);
      expect(horizontal.hidden).toBe(true);
    });

    it("fits the resized room and keeps the drawing, Undo and zoom", async () => {
      const { box, stage, drawing, drawThrough } = await withRoom(1600, 1200);
      drawThrough([100, 100], [200, 200]);
      drawing.changeCanvas({ zoom: 2 });
      stage.style.width = "300px";
      await frames();
      expect(box().width).toBeCloseTo(300, 0);
      expect(box().height).toBeCloseTo(400, 0);
      expect(drawing.view.fit).toEqual({ width: expect.closeTo(800, 6) });
      expect(drawing.view.zoom).toBe(2);
      expect(drawing.shapes).toHaveLength(1);
      drawing.undo();
      expect(drawing.shapes).toHaveLength(0);
    });

    it("rejects other fit modes and invalid reference dimensions", () => {
      const container = document.createElement("div");
      for (const fit of ["width", "auto"] as const) {
        expect(() => mountDrawingApp(container, { fit, scrollBeyond })).toThrow(TypeError);
      }
      expect(() =>
        mountDrawingApp(container, {
          scrollBeyond: { height: 600 } as typeof scrollBeyond,
        }),
      ).toThrow(TypeError);
      expect(() =>
        mountDrawingApp(container, {
          scrollBeyond: { width: 800, height: Infinity },
        }),
      ).toThrow(RangeError);
    });

    it("passes axe with both scroll bars visible", async () => {
      const { root, vertical, horizontal } = await withRoom(1600, 1200);
      expect(vertical.hidden).toBe(false);
      expect(horizontal.hidden).toBe(false);
      expect(await axeViolations(root)).toEqual([]);
    });
  });

  describe('mountDrawingApp with fit: "width"', () => {
    it("draws a line at the same drawing points zoomed in 2 times as at 100%", async () => {
      const { drawing, drawThrough } = await setup({ ...TALL, fit: "width" });
      drawing.changeCanvas({ scrollBy: { x: 0, y: 600 } });
      const through: [number, number][] = [
        [300, 1500],
        [500, 1600],
        [700, 1550],
      ];
      const ends = (nodes: number[]) => [...nodes.slice(0, 2), ...nodes.slice(-2)];
      const atOne = ends(drawThrough(...through));
      drawing.changeCanvas({ zoom: 2, at: { x: 500, y: 1550 } });
      expect(drawing.view.zoom).toBe(2);
      const atTwo = ends(drawThrough(...through));
      expect(atTwo).toHaveLength(4);
      for (const [i, v] of atOne.entries())
        expect(Math.abs((atTwo[i] as number) - v)).toBeLessThanOrEqual(2);
    });

    it("keeps the picture of backgroundImage under the lines while it scrolls and zooms", async () => {
      const { drawing, canvas, box, clientOf, drawThrough, pointAt } = await setup({
        backgroundImage: tallPicture(),
        fit: "width",
      });
      expect([drawing.width, drawing.height]).toEqual([TALL.width, TALL.height]);
      const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
      const pixelAt = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
        const b = box();
        const k = canvas.width / b.width;
        return [
          ...ctx.getImageData(
            Math.floor((clientX - b.left) * k),
            Math.floor((clientY - b.top) * k),
            1,
            1,
          ).data,
        ];
      };
      const cellsMatch = () =>
        eventually(() => {
          const b = box();
          for (const [x, y] of [
            [0.25, 0.25],
            [0.5, 0.5],
            [0.75, 0.8],
          ] as const) {
            const { x: dx, y: dy } = pointAt(b.left + b.width * x, b.top + b.height * y);
            const center = [
              Math.floor(dx / CELL) * CELL + CELL / 2,
              Math.floor(dy / CELL) * CELL + CELL / 2,
            ];
            expect(pixelAt(clientOf(center[0]!, center[1]!))).toEqual(
              cellColor(center[0]!, center[1]!),
            );
          }
        });
      await cellsMatch();
      drawing.changeCanvas({ scrollBy: { x: 0, y: 1234 } });
      await cellsMatch();
      drawing.changeCanvas({ zoom: 2.5, at: { x: 700, y: 2100 } });
      drawing.changeCanvas({ scrollBy: { x: -37, y: 211 } });
      await cellsMatch();
      const view = pointAt(box().left, box().top);
      const at: [number, number] = [view.x + 80, view.y + 80];
      drawThrough(at, [at[0] + 40, at[1] + 30]);
      await eventually(() => {
        const [r, g, b] = pixelAt(clientOf(...at));
        expect(Math.max(r!, g!, b!)).toBeLessThan(80);
      });
    });

    it("puts the zoom bar left of the scroll bar", async () => {
      const { container, bar } = await setup({ ...TALL, fit: "width" });
      const zoom = container.querySelector(".p2d-zoom")!.getBoundingClientRect();
      expect(zoom.right).toBeLessThanOrEqual(bar()!.getBoundingClientRect().left);
    });

    it("has no scroll bar with the default fit", async () => {
      const { bar } = await setup({ ...TALL });
      expect(bar()).toBeNull();
    });

    it("throws a TypeError for a fit it does not know", () => {
      const container = document.createElement("div");
      document.body.append(container);
      later(() => container.remove());
      expect(() => mountDrawingApp(container, { fit: "cover" as "auto" })).toThrow(TypeError);
    });
  });
});

describe("the hint of a paper larger than the screen", () => {
  it("is in the middle of what shows of the paper, all of it on a phone", async () => {
    const container = document.createElement("div");
    container.style.cssText = "position:fixed;left:0;top:0;width:390px;height:844px";
    document.body.append(container);
    later(() => container.remove());
    const app = mountDrawingApp(container, {
      width: 2000,
      height: 3000,
      scrollBeyond: { width: 800, height: 1000 },
    });
    later(() => app.destroy());
    const canvas = container.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
    const hint = container.querySelector<HTMLElement>(".p2d-app-hint")!;
    await eventually(() => {
      const view = canvas.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(hint);
      const box = text.getBoundingClientRect();
      expect(box.width).toBeGreaterThan(0);
      expect(box.left).toBeGreaterThanOrEqual(view.left);
      expect(box.right).toBeLessThanOrEqual(view.right);
      expect(box.top).toBeGreaterThanOrEqual(view.top);
      expect(box.bottom).toBeLessThanOrEqual(view.bottom);
    });
  });
});
