import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { cdp, page, server } from "vitest/browser";
import { drawLine, frames, setup } from "../../testing/app-main-mount.ts";
import { addShape } from "../../testing/shapes.ts";
import { later } from "../../testing/ui.ts";

type Mounted = ReturnType<typeof setup>;
type Point = readonly [x: number, y: number];

const CLUSTERS = ".p2d-history, .p2d-zoom, .p2d-app-files, .p2d-app-controls, .p2d-app-side";
const SIZES = [
  ["a wide screen", 1280, 800],
  ["a phone", 390, 780],
  ["a phone held sideways", 844, 390],
  ["a small dialog", 360, 420],
] as const;

const boxOf = ({ part }: Mounted, selector: string) => part(selector)!.getBoundingClientRect();
const middleOf = (box: DOMRect): Point => [box.left + box.width / 2, box.top + box.height / 2];
const overlap = (a: DOMRect, b: DOMRect) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
const clustersOf = ({ root }: Mounted) =>
  [...root.querySelectorAll<HTMLElement>(CLUSTERS)].filter((cluster) => cluster.checkVisibility());

function onScreen({ app, canvas }: Mounted, x: number, y: number): Point {
  const box = canvas.getBoundingClientRect();
  const from = app.drawing.pointOf({ clientX: box.left, clientY: box.top });
  const { zoom } = app.drawing.view;
  return [box.left + (x - from.x) * zoom, box.top + (y - from.y) * zoom];
}

async function mount(width: number, height: number, options: DrawingAppOptions = {}) {
  await page.viewport(width, height);
  later(() => void page.viewport(1280, 800));
  const mounted = setup(options, width, height);
  await frames();
  return mounted;
}

const SQUARE = "M0 0H400V300H0Z";
const STYLE = { strokeStyle: "#1f2328", lineWidth: 4 };

function drawnBox(mounted: Mounted): DOMRect {
  const [left, top] = onScreen(mounted, -2, -2);
  const [right, bottom] = onScreen(mounted, 402, 302);
  return new DOMRect(left, top, right - left, bottom - top);
}

function pointer(canvas: Element, type: string, [clientX, clientY]: Point, init = {}) {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    isPrimary: true,
    pointerType: "mouse",
    buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1,
    clientX,
    clientY,
    ...init,
  });
  canvas.dispatchEvent(event);
}

const fadedOf = (mounted: Mounted) =>
  clustersOf(mounted)
    .filter((cluster) => cluster.hasAttribute("data-p2d-under"))
    .map((cluster) => cluster.classList[0]);

describe("the tools float over an infinite canvas", () => {
  for (const [name, width, height] of SIZES) {
    it(`takes the whole app, and starts and shows everything clear of the tools, on ${name}`, async () => {
      const mounted = await mount(width, height);
      const { app, button } = mounted;
      const whole = boxOf(mounted, ".p2d-app-frame");
      const canvas = boxOf(mounted, ".p2d-app-canvas");
      for (const side of ["left", "top", "right", "bottom"] as const) {
        expect(canvas[side], side).toBeCloseTo(whole[side], 0);
      }

      const start = onScreen(mounted, 0, 0);
      const corner = new DOMRect(start[0], start[1], 1, 1);
      for (const cluster of clustersOf(mounted)) {
        expect(overlap(corner, cluster.getBoundingClientRect()), cluster.className).toBe(false);
      }
      const low = height === 390;
      expect(start[low ? 1 : 0]).toBeCloseTo(canvas[low ? "top" : "left"], 0);
      expect(start[low ? 0 : 1]).toBeGreaterThan(canvas[low ? "left" : "top"] + 30);

      addShape(app.drawing, SQUARE, STYLE);
      button("Show everything")!.click();
      await frames();
      for (const cluster of clustersOf(mounted)) {
        const covered = overlap(drawnBox(mounted), cluster.getBoundingClientRect());
        expect(covered, cluster.className).toBe(false);
      }

      button("Back to 100%")!.click();
      await frames();
      expect(onScreen(mounted, 0, 0)[0]).toBeCloseTo(start[0], 1);
      expect(onScreen(mounted, 0, 0)[1]).toBeCloseTo(start[1], 1);
    });
  }

  it("shows everything to the left of the list of shapes while it is open", async () => {
    const mounted = await mount(1280, 800);
    const { app, button, side, toggle } = mounted;
    addShape(app.drawing, SQUARE, STYLE);
    const canvas = boxOf(mounted, ".p2d-app-canvas");
    toggle().click();
    await frames();
    expect(boxOf(mounted, ".p2d-app-canvas")).toEqual(canvas);
    button("Show everything")!.click();
    await frames();
    const drawn = drawnBox(mounted);
    expect(drawn.right).toBeLessThanOrEqual(side().getBoundingClientRect().left);
    for (const cluster of clustersOf(mounted)) {
      expect(overlap(drawn, cluster.getBoundingClientRect()), cluster.className).toBe(false);
    }
  });

  describe("the list of shapes opens over the selected shape", () => {
    async function underTheList(scrollToTheLeft: number) {
      const mounted = await mount(1280, 800, { tool: "select" });
      const { app, side, toggle } = mounted;
      const id = addShape(app.drawing, SQUARE, STYLE);
      app.drawing.changeCanvas({ scrollBy: { x: -scrollToTheLeft, y: 0 } });
      app.drawing.select([id]);
      await frames();
      const before = drawnBox(mounted);
      const press = async () => {
        toggle().click();
        await frames();
      };
      await press();
      return { ...mounted, before, press, list: () => side().getBoundingClientRect() };
    }

    it("scrolls the shape to the left of the list, and back when the list closes", async () => {
      const t = await underTheList(800);
      expect(t.before.right).toBeGreaterThan(t.list().left);
      expect(drawnBox(t).right).toBeLessThanOrEqual(t.list().left);
      expect(drawnBox(t).top).toBeCloseTo(t.before.top, 1);
      await t.press();
      expect(drawnBox(t).left).toBeCloseTo(t.before.left, 1);
    });

    it("leaves a view that was moved while the list was open", async () => {
      const t = await underTheList(800);
      t.app.drawing.changeCanvas({ scrollBy: { x: 0, y: 40 } });
      const moved = drawnBox(t);
      await t.press();
      expect(drawnBox(t).left).toBeCloseTo(moved.left, 1);
      expect(drawnBox(t).top).toBeCloseTo(moved.top, 1);
    });

    it("leaves a shape that is clear of the list where it is", async () => {
      const t = await underTheList(0);
      expect(t.before.right).toBeLessThan(t.list().left);
      expect(drawnBox(t).left).toBeCloseTo(t.before.left, 1);
    });
  });

  it("follows a turned phone until the view is moved, and then leaves the view alone", async () => {
    const mounted = await mount(390, 780);
    const { app, container } = mounted;
    const turn = async (width: number, height: number) => {
      container.style.width = `${width}px`;
      container.style.height = `${height}px`;
      await page.viewport(width, height);
      await frames();
    };
    await turn(844, 390);
    expect(onScreen(mounted, 0, 0)[0]).toBeGreaterThan(boxOf(mounted, ".p2d-app-controls").right);
    app.drawing.changeCanvas({ scrollBy: { x: 100, y: 50 } });
    await frames();
    const moved = onScreen(mounted, 0, 0);
    await turn(390, 780);
    expect(onScreen(mounted, 0, 0)[0]).toBeCloseTo(moved[0], 1);
    expect(onScreen(mounted, 0, 0)[1]).toBeCloseTo(moved[1], 1);
  });

  it("puts the notice after Clear over the tools", async () => {
    for (const [, width, height] of SIZES) {
      const mounted = await mount(width, height, { confirmClear: () => true });
      drawLine(mounted.canvas);
      mounted.button("New page")!.click();
      await frames();
      const notice = boxOf(mounted, ".p2d-notice-box");
      for (const cluster of clustersOf(mounted)) {
        const covered = overlap(notice, cluster.getBoundingClientRect());
        expect(covered, `${cluster.className} at ${width}×${height}`).toBe(false);
      }
    }
  });

  for (const pointerType of ["mouse", "touch"]) {
    it(`draws on under the tools, which fade until the ${pointerType} is lifted or cancelled`, async () => {
      const mounted = await mount(390, 780);
      const { app, canvas, root } = mounted;
      const from = middleOf(boxOf(mounted, ".p2d-app-canvas"));
      const tools = boxOf(mounted, ".p2d-app-controls");
      const to = middleOf(tools);
      const controls = root.querySelector<HTMLElement>(".p2d-app-controls")!;
      controls.style.transition = "none";
      const opacity = () => getComputedStyle(controls).opacity;
      const init = { pointerType };

      pointer(canvas, "pointerdown", from, init);
      expect(fadedOf(mounted)).toEqual([]);
      pointer(canvas, "pointermove", [to[0], tools.top - 20], init);
      expect(fadedOf(mounted)).toEqual([]);
      pointer(canvas, "pointermove", [to[0], tools.top - 10], init);
      expect(fadedOf(mounted)).toEqual(["p2d-app-controls"]);
      pointer(canvas, "pointermove", to, init);
      expect(opacity()).toBe("0.25");
      pointer(canvas, "pointerup", to, init);
      expect(fadedOf(mounted)).toEqual([]);
      expect(opacity()).toBe("1");
      expect(app.drawing.shapes).toHaveLength(1);
      expect(app.tool).toBe("pen");

      pointer(canvas, "pointerdown", from, init);
      pointer(canvas, "pointermove", to, init);
      expect(fadedOf(mounted)).toEqual(["p2d-app-controls"]);
      pointer(canvas, "pointercancel", to, init);
      expect(fadedOf(mounted)).toEqual([]);
    });
  }

  it("lets a line start between the clusters of the top bar", async () => {
    const mounted = await mount(1280, 800);
    const zoom = boxOf(mounted, ".p2d-zoom");
    const files = boxOf(mounted, ".p2d-app-files");
    const between = [(zoom.right + files.left) / 2, zoom.top + zoom.height / 2] as const;
    expect(document.elementFromPoint(...between)).toBe(mounted.canvas);
  });

  it("keeps the tools outside a paper and with the colors laid out", async () => {
    for (const options of [{ width: 800, height: 600 }, { paintPopover: false }]) {
      const mounted = await mount(1000, 700, options);
      expect(mounted.root.hasAttribute("data-p2d-float")).toBe(false);
      const stage = boxOf(mounted, ".p2d-app-stage");
      for (const cluster of clustersOf(mounted)) {
        expect(overlap(stage, cluster.getBoundingClientRect()), cluster.className).toBe(false);
      }
    }
  });
});

describe.runIf(server.browser === "chromium")("a real pointer over the floating tools", () => {
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: readonly Point[]) =>
    cdp().send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
  const mouse = (type: "mousePressed" | "mouseMoved" | "mouseReleased", [x, y]: Point) =>
    cdp().send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: "left",
      buttons: 1,
      clickCount: 1,
    });
  const between = (a: Point, b: Point, t: number): Point => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
  ];
  const STEPS = 10;

  async function withRealCapture() {
    const mounted = await mount(390, 780);
    Reflect.deleteProperty(mounted.canvas, "setPointerCapture");
    return mounted;
  }

  async function withTouch(run: () => Promise<void>) {
    await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    try {
      await run();
    } finally {
      await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
    }
  }

  async function expectOneLineToTheTools(mounted: Mounted, lift: () => Promise<unknown>) {
    const [, y] = middleOf(boxOf(mounted, ".p2d-app-controls"));
    expect(fadedOf(mounted)).toEqual(["p2d-app-controls"]);
    await lift();
    await frames();
    expect(fadedOf(mounted)).toEqual([]);
    const { drawing } = mounted.app;
    expect(drawing.shapes).toHaveLength(1);
    expect(mounted.app.tool).toBe("pen");
    drawing.select([drawing.shapes[0]!.id]);
    const { bottom } = drawing.selection.bounds!;
    expect(onScreen(mounted, 0, bottom)[1]).toBeGreaterThan(y - 5);
  }

  it("draws one line from the middle to the middle of the tools with a mouse", async () => {
    const mounted = await withRealCapture();
    const from = middleOf(boxOf(mounted, ".p2d-app-canvas"));
    const to = middleOf(boxOf(mounted, ".p2d-app-controls"));
    await mouse("mousePressed", from);
    for (let i = 1; i <= STEPS; i++) await mouse("mouseMoved", between(from, to, i / STEPS));
    await expectOneLineToTheTools(mounted, () => mouse("mouseReleased", to));
  });

  it("draws one line from the middle to the middle of the tools with a finger", async () => {
    await withTouch(async () => {
      const mounted = await withRealCapture();
      const from = middleOf(boxOf(mounted, ".p2d-app-canvas"));
      const to = middleOf(boxOf(mounted, ".p2d-app-controls"));
      await touch("touchStart", [from]);
      for (let i = 1; i <= STEPS; i++) await touch("touchMove", [between(from, to, i / STEPS)]);
      await expectOneLineToTheTools(mounted, () => touch("touchEnd", []));
    });
  });

  it("keeps zooming while one of the two fingers is over the tools", async () => {
    await withTouch(async () => {
      const mounted = await withRealCapture();
      const { app } = mounted;
      const [x, y] = middleOf(boxOf(mounted, ".p2d-app-canvas"));
      const to = middleOf(boxOf(mounted, ".p2d-app-controls"));
      const still: Point = [x, y - 60];
      const from: Point = [x, y + 60];
      await touch("touchStart", [still]);
      await touch("touchStart", [still, from]);
      let before = app.drawing.view.zoom;
      for (let i = 1; i <= STEPS; i++) {
        await touch("touchMove", [still, between(from, to, i / STEPS)]);
        await frames();
        expect(app.drawing.view.zoom).toBeGreaterThan(before);
        before = app.drawing.view.zoom;
      }
      await touch("touchEnd", []);
      await frames();
      expect(app.drawing.shapes).toHaveLength(0);
      expect(app.tool).toBe("pen");
    });
  });
});
// 時間を測るための一時的な行
