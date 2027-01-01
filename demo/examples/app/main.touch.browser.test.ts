import { type DrawingAppOptions, mountDrawingApp } from "path2draw/ui";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cdp, page, server } from "vitest/browser";
import { paperBox } from "../../testing/paper.ts";
import { later } from "../../testing/ui.ts";

type Point = readonly [x: number, y: number];

const PHONE = { width: 390, height: 844 };
const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

// Synthetic pointer events go to the element they are sent to, so they cannot show what a finger
// beside the paper does. These fingers are the browser's own: it finds the element under each one
// and decides whether the page zooms
describe.runIf(server.browser === "chromium")("fingers of a touch screen on the app", () => {
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: readonly Point[]) =>
    cdp().send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });

  const between = (a: Point, b: Point, t: number): Point => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
  ];

  async function twoFingers(from: readonly [Point, Point], to: readonly [Point, Point]) {
    const STEPS = 12;
    await touch("touchStart", [from[0]]);
    await touch("touchStart", from);
    for (let i = 1; i <= STEPS; i++) {
      await touch("touchMove", [
        between(from[0], to[0], i / STEPS),
        between(from[1], to[1], i / STEPS),
      ]);
    }
    await touch("touchEnd", []);
    await frames();
  }

  async function oneFinger(from: Point, to: Point) {
    const STEPS = 10;
    await touch("touchStart", [from]);
    for (let i = 1; i <= STEPS; i++) await touch("touchMove", [between(from, to, i / STEPS)]);
    await touch("touchEnd", []);
    await frames();
  }

  const pageScale = () => (window.top ?? window).visualViewport?.scale ?? 1;

  beforeEach(async () => {
    await page.viewport(PHONE.width, PHONE.height);
    await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  });

  afterEach(async () => {
    await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await cdp().send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });
    await page.viewport(1280, 800);
  });

  async function setup(options: DrawingAppOptions = {}) {
    const container = document.createElement("div");
    container.style.cssText = `position:fixed;left:0;top:0;width:${PHONE.width}px;height:${PHONE.height}px;box-sizing:border-box;padding:8px`;
    document.body.append(container);
    later(() => container.remove());
    const app = mountDrawingApp(container, {
      width: 1280,
      height: 960,
      scrollBeyond: { width: 1280, height: 960 },
      layers: false,
      export: false,
      ...options,
    });
    later(() => app.destroy());
    const { drawing } = app;
    const stage = container.querySelector<HTMLElement>(".p2d-app-stage")!;
    const canvas = container.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
    await frames();
    const paper = () => paperBox(canvas);
    const start = paper();
    const room = stage.getBoundingClientRect();
    const middle = start.left + start.width / 2;
    const onPaper = start.bottom - 40;
    const onDesk = start.bottom + (room.bottom - start.bottom) / 2;
    expect(room.bottom - start.bottom).toBeGreaterThan(100);
    return { app, drawing, canvas, paper, start, room, middle, onPaper, onDesk };
  }

  it("B1: pinch with one finger on the paper and one on the desk, and no line stays", async () => {
    const { drawing, middle, onPaper, onDesk } = await setup();
    await twoFingers(
      [
        [middle, onPaper],
        [middle, onDesk],
      ],
      [
        [middle, onPaper - 80],
        [middle, onDesk + 60],
      ],
    );
    expect(drawing.view.zoom).toBeGreaterThan(1.5);
    expect(drawing.shapes).toHaveLength(0);
    expect(pageScale()).toBe(1);
  });

  it("B2: pinch with both fingers on the desk, and the page is not zoomed", async () => {
    const { drawing, middle, onDesk } = await setup();
    await twoFingers(
      [
        [middle - 30, onDesk],
        [middle + 30, onDesk],
      ],
      [
        [middle - 90, onDesk],
        [middle + 90, onDesk],
      ],
    );
    expect(drawing.view.zoom).toBeGreaterThan(2);
    expect(drawing.shapes).toHaveLength(0);
    expect(pageScale()).toBe(1);
  });

  it("B3: zoomed in, move the paper with one finger on it and one on the desk", async () => {
    const { drawing, paper, middle, onPaper, onDesk } = await setup();
    drawing.changeCanvas({ zoom: 1.3 });
    await frames();
    const before = paper();
    expect(before.bottom).toBeLessThan(onDesk - 20);
    await twoFingers(
      [
        [middle - 30, onPaper],
        [middle + 30, onDesk],
      ],
      [
        [middle - 30, onPaper - 80],
        [middle + 30, onDesk - 80],
      ],
    );
    expect(paper().top).toBeCloseTo(before.top - 80, 0);
    expect(paper().left).toBeCloseTo(before.left, 0);
    expect(drawing.view.zoom).toBeCloseTo(1.3, 5);
    expect(drawing.shapes).toHaveLength(0);
  });

  it("B4: the same with the finger on the desk first", async () => {
    const { drawing, paper, middle, onPaper, onDesk } = await setup();
    drawing.changeCanvas({ zoom: 1.3 });
    await frames();
    const before = paper();
    await twoFingers(
      [
        [middle + 30, onDesk],
        [middle - 30, onPaper],
      ],
      [
        [middle + 30, onDesk - 80],
        [middle - 30, onPaper - 80],
      ],
    );
    expect(paper().top).toBeCloseTo(before.top - 80, 0);
    expect(paper().left).toBeCloseTo(before.left, 0);
    expect(drawing.shapes).toHaveLength(0);
  });

  it("moves the paper at 100% with two fingers on it", async () => {
    const { drawing, paper, start, middle } = await setup();
    const y = start.top + start.height / 2;
    await twoFingers(
      [
        [middle - 40, y + 40],
        [middle + 40, y + 40],
      ],
      [
        [middle - 40, y - 40],
        [middle + 40, y - 40],
      ],
    );
    expect(paper().top).toBeCloseTo(start.top - 80, 0);
    expect(paper().left).toBeCloseTo(start.left, 0);
    expect(drawing.view.zoom).toBe(1);
    expect(drawing.shapes).toHaveLength(0);
    expect(pageScale()).toBe(1);
  });

  it("selects the shapes one finger drags a frame over, and moves them together", async () => {
    const { drawing, start } = await setup({ tool: "select" });
    const style = { strokeStyle: "#111", fillStyle: "#ccc", lineWidth: 8 };
    drawing.update([
      { id: "a", d: "M300 300H500V500H300Z", style },
      { id: "b", d: "M700 300H900V500H700Z", style },
      { id: "c", d: "M300 800H500V900H300Z", style },
    ]);
    const at = (x: number, y: number): Point => [
      start.left + (x * start.width) / drawing.width,
      start.top + (y * start.width) / drawing.width,
    ];
    const { view } = drawing;
    const moved = () => drawing.shapes.map(({ transform: m }) => m?.slice(4).map(Math.round));

    await oneFinger(at(150, 150), at(800, 400));
    expect(drawing.selection.ids).toEqual(["a", "b"]);
    await oneFinger(at(400, 400), at(500, 500));
    expect(moved()).toEqual([[100, 100], [100, 100], undefined]);
    expect(drawing.view).toEqual(view);
    expect(pageScale()).toBe(1);
    drawing.undo();
    expect(moved()).toEqual([undefined, undefined, undefined]);
  });

  it("draws a line that one finger starts on the desk, and shows it only on the paper", async () => {
    const { drawing, canvas, paper, start, middle, onDesk } = await setup();
    await oneFinger([middle, onDesk], [middle, start.bottom - 80]);
    expect(drawing.shapes).toHaveLength(1);
    const box = canvas.getBoundingClientRect();
    const scale = canvas.width / box.width;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const rowAcrossTheLine = (y: number) =>
      ctx.getImageData(
        Math.round((middle - box.left - 6) * scale),
        Math.round((y - box.top) * scale),
        Math.round(12 * scale),
        1,
      ).data;
    const alphaAround = (y: number) =>
      Math.max(...rowAcrossTheLine(y).filter((_, i) => i % 4 === 3));
    expect(alphaAround(onDesk - 10)).toBe(0);
    expect(alphaAround(start.bottom + 10)).toBe(0);
    const inkAcross = (y: number) => {
      const data = rowAcrossTheLine(y);
      let ink = 0;
      for (let i = 0; i < data.length; i += 4) {
        ink += 1 - Math.max(data[i] ?? 255, data[i + 1] ?? 255, data[i + 2] ?? 255) / 255;
      }
      return ink / scale;
    };
    const lineWidth = drawing.shapes[0]?.style.lineWidth ?? 0;
    expect(inkAcross(start.bottom - 40)).toBeCloseTo(
      (lineWidth * paper().width) / drawing.width,
      0,
    );
  });
});
// 時間を測るための一時的な行
