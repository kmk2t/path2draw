import { type DrawingAppOptions, mountDrawingApp } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { key } from "../../testing/app-main-mount.ts";
import { paperBox } from "../../testing/paper.ts";
import { addShape } from "../../testing/shapes.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

type At = { clientX: number; clientY: number };
type Pair = [At, At];

const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const at = (clientX: number, clientY: number): At => ({ clientX, clientY });

async function setup(options: DrawingAppOptions = {}, width = 390, height = 844) {
  const container = document.createElement("div");
  container.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px`;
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
  const root = container.querySelector<HTMLElement>(".p2d-app")!;
  const stage = container.querySelector<HTMLElement>(".p2d-app-stage")!;
  const canvas = container.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
  canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
  const room = () => stage.getBoundingClientRect();
  const paper = () => paperBox(canvas);
  const part = (selector: string) => container.querySelector<HTMLElement>(selector);
  const centerPoint = () => {
    const r = room();
    const { x, y } = drawing.pointOf({
      clientX: r.left + r.width / 2,
      clientY: r.top + r.height / 2,
    } as MouseEvent);
    return { x, y };
  };
  const pointer = (type: string, to: At, init: PointerEventInit = {}) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType: "mouse",
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        ...to,
        ...init,
      }),
    );
  const one = { pointerType: "touch", pointerId: 11, isPrimary: true };
  const two = { pointerType: "touch", pointerId: 12, isPrimary: false };
  const lerp = (a: At, b: At, t: number) =>
    at(a.clientX + (b.clientX - a.clientX) * t, a.clientY + (b.clientY - a.clientY) * t);
  const down = (from: Pair) => {
    pointer("pointerdown", from[0], one);
    pointer("pointerdown", from[1], two);
  };
  const moveFingers = (from: Pair, to: Pair, steps: number) => {
    for (let i = 1; i <= steps; i++) {
      pointer("pointermove", lerp(from[0], to[0], i / steps), one);
      pointer("pointermove", lerp(from[1], to[1], i / steps), two);
    }
  };
  const twoFingers = (from: Pair, to: Pair, steps = 20) => {
    down(from);
    moveFingers(from, to, steps);
    pointer("pointerup", to[0], one);
    pointer("pointerup", to[1], two);
  };
  const pair = (x: number, y: number, gap = 40): Pair => [at(x - gap / 2, y), at(x + gap / 2, y)];
  const shift = (from: Pair, dx: number, dy: number): Pair => [
    at(from[0].clientX + dx, from[0].clientY + dy),
    at(from[1].clientX + dx, from[1].clientY + dy),
  ];
  const pan = (dx: number, dy: number, from?: Pair) => {
    const p = paper();
    const start = from ?? pair(p.left + p.width / 2, p.top + p.height / 2);
    twoFingers(start, shift(start, dx, dy), Math.max(1, Math.ceil(Math.hypot(dx, dy) / 4)));
  };
  const press = (name: string, times = 1, target: EventTarget = root) => {
    const events: KeyboardEvent[] = [];
    for (let i = 0; i < times; i++) events.push(key(target, { key: name }));
    return events;
  };
  await frames();
  return {
    container,
    app,
    drawing,
    root,
    stage,
    canvas,
    room,
    paper,
    part,
    centerPoint,
    pointer,
    one,
    two,
    twoFingers,
    pair,
    shift,
    pan,
    press,
    at,
  };
}

const rectOf = (r: DOMRect) => ({ left: r.left, top: r.top, width: r.width, height: r.height });
const centered = (inner: DOMRect, outer: DOMRect, tolerance = 1) => {
  expect(Math.abs(inner.left - outer.left - (outer.right - inner.right))).toBeLessThanOrEqual(
    tolerance,
  );
  expect(Math.abs(inner.top - outer.top - (outer.bottom - inner.bottom))).toBeLessThanOrEqual(
    tolerance,
  );
};
const sameBox = (a: DOMRect, b: DOMRect, tolerance: number) => {
  const [x, y] = [rectOf(a), rectOf(b)];
  for (const k of ["left", "top", "width", "height"] as const) {
    expect(Math.abs(x[k] - y[k])).toBeLessThanOrEqual(tolerance);
  }
};

describe("panning the paper in the room", () => {
  it("the canvas fills the room, and the paper starts in its middle with the hint of the page", async () => {
    const { canvas, stage, room, paper } = await setup({ labels: { drawHere: "Draw here" } });
    sameBox(canvas.getBoundingClientRect(), room(), 0.5);
    centered(paper(), room());
    expect(paper().width / paper().height).toBeCloseTo(1280 / 960, 2);
    const element = stage.querySelector<HTMLElement>(":scope > .p2d-app-paper")!;
    const hint = element.querySelector<HTMLElement>(".p2d-app-hint")!;
    expect(hint).not.toBeNull();
    const [h, p] = [hint.getBoundingClientRect(), paper()];
    expect(Math.abs(h.left + h.width / 2 - (p.left + p.width / 2))).toBeLessThanOrEqual(2);
    expect(Math.abs(h.top + h.height / 2 - (p.top + p.height / 2))).toBeLessThanOrEqual(2);
    expect(getComputedStyle(element, "::after").boxShadow).not.toBe("none");
  });

  it("zoomed to 300%, the canvas is still the room and the paper is bigger than the room", async () => {
    const { canvas, drawing, room, paper } = await setup();
    const before = paper().width;
    drawing.changeCanvas({ zoom: 3 });
    await frames();
    sameBox(canvas.getBoundingClientRect(), room(), 0.5);
    expect(Math.abs(paper().width - 3 * before)).toBeLessThanOrEqual(1);
    expect(paper().width).toBeGreaterThan(room().width);
    expect(Math.abs(canvas.width - room().width * devicePixelRatio)).toBeLessThanOrEqual(2);
  });

  it("two fingers move the paper at 100%, up by 80px", async () => {
    const { drawing, paper, pan } = await setup();
    const before = paper();
    pan(0, -80);
    expect(Math.abs(paper().top - (before.top - 80))).toBeLessThanOrEqual(2);
    expect(Math.abs(paper().left - before.left)).toBeLessThanOrEqual(2);
    expect(drawing.shapes).toHaveLength(0);
    expect(drawing.view.zoom).toBeCloseTo(1, 1);
  });

  it("two fingers move the paper also when one or both of them are on the desk", async () => {
    const a = await setup();
    const p = a.paper();
    const start: [At, At] = [
      at(p.left + p.width / 2, p.top + p.height / 2),
      at(p.left + p.width / 2, p.bottom + 40),
    ];
    a.twoFingers(start, a.shift(start, -30, -60), 20);
    const moved = a.paper();
    expect(Math.abs(moved.left - (p.left - 30))).toBeLessThanOrEqual(3);
    expect(Math.abs(moved.top - (p.top - 60))).toBeLessThanOrEqual(3);
    expect(a.drawing.shapes).toHaveLength(0);

    const b = await setup();
    const y = b.paper().bottom + 60;
    const x = b.room().left + b.room().width / 2;
    b.twoFingers(b.pair(x, y, 60), b.pair(x, y, 180), 30);
    expect(b.drawing.view.zoom).toBeGreaterThan(2);
    expect(b.drawing.shapes).toHaveLength(0);
  });

  it("however far two fingers move it, an edge of the paper stops in the middle of the room", async () => {
    const directions = [
      { dx: 300, dy: 0, axis: "x", end: 0 },
      { dx: -300, dy: 0, axis: "x", end: 1280 },
      { dx: 0, dy: 300, axis: "y", end: 0 },
      { dx: 0, dy: -300, axis: "y", end: 960 },
    ] as const;
    for (const { dx, dy, axis, end } of directions) {
      const { drawing, room, centerPoint, pan, pair } = await setup();
      const r = room();
      const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
      const acrossTheMoveSoThatOneFingerMovingAloneDoesNotZoom: [At, At] = dx
        ? [at(cx, cy - 20), at(cx, cy + 20)]
        : pair(cx, cy);
      const from = acrossTheMoveSoThatOneFingerMovingAloneDoesNotZoom;
      for (let i = 0; i < 5; i++) {
        pan(dx, dy, from);
        const c = centerPoint();
        expect(c.x).toBeGreaterThanOrEqual(-1);
        expect(c.x).toBeLessThanOrEqual(1281);
        expect(c.y).toBeGreaterThanOrEqual(-1);
        expect(c.y).toBeLessThanOrEqual(961);
      }
      expect(Math.abs(centerPoint()[axis] - end)).toBeLessThanOrEqual(3);
      drawing.changeCanvas({ zoom: 3 });
      pan(dx, dy, from);
      const c = centerPoint();
      expect(c.x).toBeGreaterThanOrEqual(-1);
      expect(c.x).toBeLessThanOrEqual(1281);
      expect(c.y).toBeGreaterThanOrEqual(-1);
      expect(c.y).toBeLessThanOrEqual(961);
    }
  });

  it("a second finger cancels the line the first finger was drawing", async () => {
    const { drawing, paper, pointer, one, two, at } = await setup();
    const p = paper();
    const [x, y] = [p.left + p.width / 2, p.top + p.height / 2];
    pointer("pointerdown", at(x, y), one);
    for (let i = 1; i <= 10; i++) pointer("pointermove", at(x + 4 * i, y), one);
    expect(drawing.active).toBe(true);
    pointer("pointerdown", at(x + 100, y), two);
    expect(drawing.active).toBe(false);
    for (let i = 1; i <= 10; i++) {
      pointer("pointermove", at(x + 40, y - 4 * i), one);
      pointer("pointermove", at(x + 100, y - 4 * i), two);
    }
    pointer("pointerup", at(x + 40, y - 40), one);
    pointer("pointerup", at(x + 100, y - 40), two);
    expect(drawing.shapes).toHaveLength(0);
    expect(Math.abs(paper().top - (p.top - 40))).toBeLessThanOrEqual(3);
  });

  it("a finger that starts on the desk draws, and only the part on the paper is kept visible", async () => {
    const { drawing, canvas, paper, pointer, one, at } = await setup();
    const p = paper();
    const x = p.left + p.width / 2;
    const startY = p.bottom + 30;
    const endY = p.bottom - 60;
    pointer("pointerdown", at(x, startY), one);
    for (let y = startY - 6; y > endY; y -= 6) pointer("pointermove", at(x, y), one);
    pointer("pointermove", at(x, endY), one);
    pointer("pointerup", at(x, endY), one);
    expect(drawing.shapes).toHaveLength(1);
    await frames();
    const box = canvas.getBoundingClientRect();
    const k = canvas.width / box.width;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const square = (clientX: number, clientY: number) =>
      ctx.getImageData(
        Math.round((clientX - box.left) * k) - 3,
        Math.round((clientY - box.top) * k) - 3,
        6,
        6,
      ).data;
    const desk = square(x, startY);
    for (let i = 3; i < desk.length; i += 4) expect(desk[i]).toBe(0);
    const inside = square(x, p.bottom - 30);
    let dark = false;
    for (let i = 0; i < inside.length; i += 4) {
      if (inside[i]! < 100 && inside[i + 1]! < 100 && inside[i + 2]! < 100 && inside[i + 3] === 255)
        dark = true;
    }
    expect(dark).toBe(true);
  });

  it("the 100% button and the 0 key put the zoom and the paper back", async () => {
    const { drawing, root, part, paper, pan } = await setup();
    const start = paper();
    pan(40, -70);
    expect(Math.abs(paper().left - start.left)).toBeGreaterThan(20);
    expect(drawing.view.zoom).toBeCloseTo(1, 1);
    part('.p2d-zoom-button[aria-label="Back to 100%"]')!.click();
    sameBox(paper(), start, 0.5);
    expect(drawing.view.zoom).toBe(1);

    drawing.changeCanvas({ zoom: 3 });
    drawing.changeCanvas({ scrollBy: { x: 50, y: 70 } });
    const event = key(root, { key: "0" });
    expect(event.defaultPrevented).toBe(true);
    expect(drawing.view.zoom).toBe(1);
    sameBox(paper(), start, 0.5);

    expect(key(root, { key: "0" }).defaultPrevented).toBe(true);
    expect(drawing.view.zoom).toBe(1);
    sameBox(paper(), start, 0.5);
  });

  it("keeps the paper in the middle when the room changes size, until it is moved", async () => {
    const { container, room, paper, pan, canvas } = await setup();
    container.style.width = "844px";
    container.style.height = "390px";
    await frames();
    await eventually(() => {
      centered(paper(), canvas.getBoundingClientRect());
    });
    const r = room();
    expect(paper().left).toBeGreaterThanOrEqual(r.left - 0.5);
    expect(paper().right).toBeLessThanOrEqual(r.right + 0.5);
    expect(paper().top).toBeGreaterThanOrEqual(r.top - 0.5);
    expect(paper().bottom).toBeLessThanOrEqual(r.bottom + 0.5);

    pan(60, 0);
    container.style.width = "390px";
    container.style.height = "844px";
    await frames();
    await eventually(() => {
      expect(room().height).toBeGreaterThan(room().width);
      expect(Math.abs(paper().left - room().left - (room().right - paper().right))).toBeGreaterThan(
        20,
      );
    });
  });

  it("zoom: false leaves the paper in the middle and does not move it", async () => {
    const { drawing, container, room, paper, pan, twoFingers, pair } = await setup({
      zoom: false,
    });
    expect(container.querySelector(".p2d-zoom")).toBeNull();
    centered(paper(), room());
    const start = paper();
    pan(50, -60);
    sameBox(paper(), start, 0.5);
    twoFingers(pair(195, 700, 60), pair(195, 700, 180), 30);
    sameBox(paper(), start, 0.5);
    expect(drawing.view.zoom).toBe(1);
  });

  it("at 100% with the whole paper in the room, the wheel and the keys are left to the page", async () => {
    const { canvas, root, paper, press } = await setup();
    const start = paper();
    const p = paper();
    const wheel = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaY: 40,
      clientX: p.left + p.width / 2,
      clientY: p.top + p.height / 2,
    });
    expect(canvas.dispatchEvent(wheel)).toBe(true);
    for (const name of ["ArrowDown", "ArrowRight", "PageDown", "End"]) {
      expect(press(name, 1, root)[0]!.defaultPrevented).toBe(false);
    }
    sameBox(paper(), start, 0.5);
  });

  it("zoomed in, the arrow keys scroll on the paper and do not go into the margin; a fitting axis stays in the middle", async () => {
    const { drawing, room, paper, press, pan } = await setup();
    drawing.changeCanvas({ zoom: 1.5 });
    await frames();
    const right = press("ArrowRight", 40);
    expect(right.slice(0, 5).every((e) => e.defaultPrevented)).toBe(true);
    expect(Math.abs(paper().right - room().right)).toBeLessThanOrEqual(1);
    press("ArrowLeft", 40);
    expect(Math.abs(paper().left - room().left)).toBeLessThanOrEqual(1);
    const top = paper().top;
    for (const name of ["ArrowDown", "ArrowUp"]) {
      for (const e of press(name)) expect(e.defaultPrevented).toBe(true);
      expect(Math.abs(paper().top - top)).toBeLessThanOrEqual(0.5);
    }

    pan(0, 100);
    expect(paper().top).toBeGreaterThan(top + 50);
    press("ArrowDown", 10);
    const middle = (b: DOMRect) => b.top + b.height / 2;
    expect(Math.abs(middle(paper()) - middle(room()))).toBeLessThanOrEqual(1);
    const settled = paper().top;
    press("ArrowUp", 3);
    expect(Math.abs(paper().top - settled)).toBeLessThanOrEqual(0.5);
  });

  describe("with a long paper", () => {
    const long = (): DrawingAppOptions => ({
      width: 1280,
      height: 5000,
      scrollBeyond: undefined,
      fit: "width",
    });

    it("End stops with the bottom of a long paper at the bottom of the room", async () => {
      const { room, paper, press, part } = await setup(long(), 600, 500);
      expect(press("End")[0]!.defaultPrevented).toBe(true);
      expect(Math.abs(paper().bottom - room().bottom)).toBeLessThanOrEqual(1);
      press("Home");
      expect(Math.abs(paper().top - room().top)).toBeLessThanOrEqual(1);
      const bar = part('.p2d-scroll[data-axis="y"]')!;
      const b = bar.getBoundingClientRect();
      expect(b.width).toBeGreaterThan(0);
      expect(b.top).toBeGreaterThanOrEqual(room().top - 0.5);
      expect(b.bottom).toBeLessThanOrEqual(room().bottom + 0.5);
      expect(Math.abs(b.right - (room().right - 4))).toBeLessThanOrEqual(1);
    });

    it("the scroll bar's thumb waits at its end while the view is in the margin", async () => {
      const { room, paper, press, part, pan } = await setup(long(), 600, 500);
      const r = room();
      pan(0, 150, [at(r.left + 280, r.top + 250), at(r.left + 320, r.top + 250)]);
      expect(paper().top).toBeGreaterThan(room().top + 20);
      const track = part('.p2d-scroll[data-axis="y"]')!.getBoundingClientRect();
      const thumb = part('.p2d-scroll[data-axis="y"] .p2d-scroll-thumb')!.getBoundingClientRect();
      expect(Math.abs(thumb.top - track.top)).toBeLessThanOrEqual(0.5);
      press("ArrowDown", 20);
      expect(paper().top).toBeLessThanOrEqual(room().top + 1);
    });
  });

  for (const [name, width, height] of [
    ["on a phone", 390, 844],
    ["on a wide app", 1000, 700],
    ["in a low and wide room", 844, 390],
  ] as const) {
    it(`the scroll bars are clear of the tools and of the top bar ${name}`, async () => {
      for (const options of [
        { width: 1280, height: 5000, scrollBeyond: undefined, fit: "width" },
        { width: 3000, height: 3000, layers: true, export: undefined },
      ] satisfies DrawingAppOptions[]) {
        const { part, stage } = await setup(options, width, height);
        const bars = [...stage.querySelectorAll<HTMLElement>(".p2d-scroll")].filter((bar) =>
          bar.checkVisibility(),
        );
        expect(bars).toHaveLength(options.fit ? 1 : 2);
        for (const bar of bars) {
          const b = bar.getBoundingClientRect();
          for (const selector of [".p2d-app-top", ".p2d-app-controls"]) {
            const other = part(selector)!.getBoundingClientRect();
            const apart =
              b.right <= other.left ||
              other.right <= b.left ||
              b.bottom <= other.top ||
              other.bottom <= b.top;
            expect(apart, `${bar.dataset.axis} and ${selector}`).toBe(true);
          }
        }
      }
    });
  }

  it("a shape that extends beyond the paper can be resized by a handle outside the paper", async () => {
    const { app, canvas, paper, pointer } = await setup({ scrollBeyond: undefined }, 1000, 500);
    const { drawing } = app;
    app.tool = "move";
    const path = addShape(drawing, "M1000 300L1400 300L1400 600L1000 600Z", {
      strokeStyle: "#000",
      lineWidth: 8,
      fillStyle: "#ffd43b",
    });
    drawing.select([path]);
    drawing.redraw();
    await frames();
    const p = paper();
    const scale = p.width / 1280;
    const client = (x: number, y: number) => at(p.left + x * scale, p.top + y * scale);
    const before = drawing.selection.bounds!;
    const corner = client(1404, 604);
    const handle = at(corner.clientX + 4, corner.clientY + 4);
    expect(handle.clientX).toBeGreaterThan(p.right);

    const box = canvas.getBoundingClientRect();
    const k = canvas.width / box.width;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const { data } = ctx.getImageData(
      Math.round((handle.clientX - box.left - 3) * k),
      Math.round((handle.clientY - box.top - 3) * k),
      Math.round(6 * k),
      Math.round(6 * k),
    );
    let drawn = false;
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) drawn = true;
    expect(drawn).toBe(true);

    pointer("pointerdown", handle);
    for (let i = 1; i <= 5; i++) {
      pointer("pointermove", at(handle.clientX + 8 * i, handle.clientY + 6 * i));
    }
    pointer("pointerup", at(handle.clientX + 40, handle.clientY + 30));
    const after = drawing.selection.bounds!;
    expect(after.width).toBeGreaterThan(before.width);
    expect(after.height).toBeGreaterThan(before.height);
    expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(2);
  });

  it("passes axe, also with the paper moved", async () => {
    const { root, drawing, pan } = await setup();
    expect(await axeViolations(root)).toEqual([]);
    pan(30, -40);
    drawing.changeCanvas({ zoom: 2 });
    await frames();
    expect(await axeViolations(root)).toEqual([]);
  });
});
