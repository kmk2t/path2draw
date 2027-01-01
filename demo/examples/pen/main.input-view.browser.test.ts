import { type Drawing, type DrawOptions, moveTool, penTool, zoomGestures } from "path2draw";
import { describe, expect, it, vi } from "vitest";
import { board, finger, LEFT, near, newCanvas, TOP } from "../../testing/pen-input.ts";
import { addShape, matrixOf, shapeOf } from "../../testing/shapes.ts";
import { later } from "../../testing/ui.ts";

const CSS_WIDTH = 400;
const CSS_HEIGHT = 300;
const clientOf = (x: number, y: number) => ({
  clientX: LEFT + x / 2,
  clientY: TOP + y / 2,
});

/** Where path data of `M x y` followed by relative `c` curves ends (rounded; a pen line is saved like this) */
function endOf(d: string | undefined): number[] {
  const [x = 0, y = 0, ...rest] = (d?.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  const end = [x, y];
  for (let i = 0; i + 5 < rest.length; i += 6) {
    end[0] = (end[0] as number) + (rest[i + 4] as number);
    end[1] = (end[1] as number) + (rest[i + 5] as number);
  }
  return end.map((n) => Math.round(n));
}

/** "change" for each onChange that changed shapes, "zoom" for each one that changed the view */
function trackEvents(drawing: Drawing): string[] {
  const events: string[] = [];
  drawing.onChange((change) => {
    if (Object.keys(change.shapes).length > 0) events.push("change");
    if (change.view) events.push("zoom");
  });
  return events;
}

function setup(options: DrawOptions = {}) {
  const canvas = newCanvas(`width:${CSS_WIDTH}px;height:${CSS_HEIGHT}px`);
  const b = board(options, canvas);
  const events = trackEvents(b.drawing);
  const wheel = (at: { clientX: number; clientY: number }, init: WheelEventInit): boolean =>
    canvas.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, cancelable: true, ...at, ...init }),
    );
  const pointAt = (at: { clientX: number; clientY: number }) => {
    const { x, y } = b.drawing.pointOf(new MouseEvent("pointermove", at));
    return { x, y };
  };
  const pointer = (type: string, at: { clientX: number; clientY: number }, init = {}) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType: "mouse",
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        ...at,
        ...init,
      }),
    );
  return { ...b, events, wheel, pointAt, pointer };
}

describe("drawing.view.zoom and changeCanvas({ zoom })", () => {
  it("is 1 by default, and a finite number out of 1 to maxZoom goes to the nearest end", () => {
    const { drawing } = setup();
    expect(drawing.view.zoom).toBe(1);
    expect(drawing.view.maxZoom).toBe(8);
    drawing.changeCanvas({ zoom: 3 });
    expect(drawing.view.zoom).toBe(3);
    drawing.changeCanvas({ zoom: 20 });
    expect(drawing.view.zoom).toBe(8);
    drawing.changeCanvas({ zoom: 0.5 });
    expect(drawing.view.zoom).toBe(1);
  });

  it("throws TypeError for non-numbers and RangeError for non-finite numbers, and keeps the view", () => {
    const { drawing } = setup();
    drawing.changeCanvas({ zoom: 2 });
    expect(() => {
      drawing.changeCanvas({ zoom: Number.NaN });
    }).toThrow(RangeError);
    expect(() => {
      drawing.changeCanvas({ zoom: Number.POSITIVE_INFINITY });
    }).toThrow(RangeError);
    expect(() => {
      drawing.changeCanvas({ zoom: Number.NEGATIVE_INFINITY });
    }).toThrow(RangeError);
    expect(() => {
      drawing.changeCanvas({ zoom: "3" as unknown as number });
    }).toThrow(TypeError);
    expect(() => drawing.changeCanvas({ zoom: 2, at: { x: Number.NaN, y: 0 } })).toThrow(
      RangeError,
    );
    expect(() =>
      drawing.changeCanvas({ zoom: Number.POSITIVE_INFINITY, at: { x: 0, y: 0 } }),
    ).toThrow(RangeError);
    expect(() => drawing.changeCanvas({ scrollBy: { x: Number.POSITIVE_INFINITY, y: 0 } })).toThrow(
      RangeError,
    );
    expect(drawing.view.zoom).toBe(2);
  });

  it("setting it zooms around the middle of the view", () => {
    const { drawing, pointAt } = setup();
    drawing.changeCanvas({ zoom: 2 });
    expect(pointAt(clientOf(400, 300))).toEqual(near(400, 300));
    expect(pointAt(clientOf(0, 0))).toEqual(near(200, 150));
  });

  it("changeCanvas with zoom and at keeps the drawing point at the same place on the canvas", () => {
    const { drawing, pointAt } = setup();
    const at = clientOf(300, 200);
    drawing.changeCanvas({ zoom: 4, at: { x: 300, y: 200 } });
    expect(drawing.view.zoom).toBe(4);
    expect(pointAt(at)).toEqual(near(300, 200));
    drawing.changeCanvas({ zoom: 2.5, at: { x: 300, y: 200 } });
    expect(pointAt(at)).toEqual(near(300, 200));
  });

  it("the view never goes outside the drawing", () => {
    const { drawing, pointAt } = setup();
    drawing.changeCanvas({ zoom: 2, at: { x: 0, y: 0 } });
    expect(pointAt(clientOf(0, 0))).toEqual(near(0, 0));
    drawing.changeCanvas({ scrollBy: { x: -1000, y: -1000 } });
    expect(pointAt(clientOf(0, 0))).toEqual(near(0, 0));
    drawing.changeCanvas({ scrollBy: { x: 10_000, y: 10_000 } });
    expect(pointAt(clientOf(800, 600))).toEqual(near(800, 600));
    drawing.changeCanvas({ zoom: 1 });
    expect(pointAt(clientOf(0, 0))).toEqual(near(0, 0));
  });

  it("changeCanvas scrollBy scrolls by CSS pixels through the zoom", () => {
    const { drawing, pointAt } = setup();
    drawing.changeCanvas({ zoom: 2, at: { x: 0, y: 0 } });
    drawing.changeCanvas({ scrollBy: { x: 50, y: 20 } });
    expect(pointAt(clientOf(0, 0))).toEqual(near(50, 20));
  });

  it("calls onChange with view: true when the view changes, with no shapes and no undo step", () => {
    const { drawing, events } = setup();
    drawing.changeCanvas({ scrollBy: { x: 30, y: 30 } });
    drawing.changeCanvas({ zoom: 1 });
    expect(events).toEqual([]);
    drawing.changeCanvas({ zoom: 2 });
    drawing.changeCanvas({ scrollBy: { x: 30, y: 0 } });
    drawing.changeCanvas({ zoom: 2 });
    expect(events).toEqual(["zoom", "zoom"]);
    expect(drawing.canUndo).toBe(false);
  });

  it("one changeCanvas is one view change however many properties it sets", () => {
    const { drawing } = setup();
    const views: boolean[] = [];
    drawing.onChange((change) => views.push(change.view));
    drawing.changeCanvas({ zoom: 3, at: { x: 100, y: 100 }, scrollBy: { x: 20, y: 20 } });
    expect(views).toEqual([true]);
    drawing.changeCanvas({ fit: "width", zoom: 2 });
    expect(views).toEqual([true, true]);
    drawing.changeCanvas({ reset: true });
    expect(views).toEqual([true, true, true]);
    drawing.changeCanvas({ reset: true });
    expect(views).toEqual([true, true, true]);
  });

  it("a line drawn zoomed in is where the pointer was in the drawing, as pointOf says", () => {
    const { drawing, pointer, pointAt } = setup({ tool: penTool() });
    drawing.changeCanvas({ zoom: 2, at: { x: 400, y: 300 } });
    const from = { clientX: LEFT + 50, clientY: TOP + 50 };
    const to = { clientX: LEFT + 150, clientY: TOP + 50 };
    expect(pointAt(from)).toEqual(near(250, 200));
    pointer("pointerdown", from);
    pointer("pointermove", { clientX: LEFT + 100, clientY: TOP + 50 });
    pointer("pointerup", to);
    const d = drawing.shapes[0]?.d;
    expect(d).toMatch(/^M250 200/);
    expect(endOf(d)).toEqual([350, 200]);
  });

  it("does not change toJSON and toSVG", () => {
    const { drawing } = setup({ background: "#fff" });
    addShape(drawing, "M100 100L700 500", { strokeStyle: "#e03131", lineWidth: 6 });
    const json = JSON.stringify(drawing);
    const svg = drawing.toSVG();
    drawing.changeCanvas({ zoom: 3, at: { x: 600, y: 400 } });
    drawing.changeCanvas({ scrollBy: { x: 40, y: -20 } });
    expect(JSON.stringify(drawing)).toBe(json);
    expect(drawing.toSVG()).toBe(svg);
  });

  it("afterDraw gets a context zoomed in drawing coordinates", () => {
    const seen: DOMMatrix[] = [];
    const { drawing, canvas } = setup({ afterDraw: (ctx) => seen.push(ctx.getTransform()) });
    drawing.redraw();
    const atOne = seen.at(-1) as DOMMatrix;
    drawing.changeCanvas({ zoom: 2, at: { x: 0, y: 0 } });
    drawing.redraw();
    expect(seen.at(-1)?.a).toBeCloseTo(atOne.a * 2);
    expect(atOne.a).toBeCloseTo(canvas.width / 800);
  });

  it("the handles of moveTool keep their reach on screen when zoomed: a corner is grabbed 4 CSS pixels away at zoom 1 and 4", () => {
    for (const zoom of [1, 4]) {
      const b = setup({ tool: moveTool() });
      const rect = addShape(b.drawing, "M300 200L500 200L500 400L300 400Z", {
        strokeStyle: "#111",
        lineWidth: 4,
        fillStyle: "#ccc",
      });
      b.drawing.changeCanvas({ zoom: zoom, at: { x: 400, y: 300 } });
      b.drawing.select([rect]);
      const centerX = LEFT + CSS_WIDTH / 2;
      const centerY = TOP + CSS_HEIGHT / 2;
      const corner = {
        clientX: centerX + ((300 - 400) / 2) * zoom - 4,
        clientY: centerY + ((200 - 300) / 2) * zoom - 4,
      };
      b.pointer("pointerdown", corner);
      b.pointer("pointermove", { clientX: corner.clientX + 20, clientY: corner.clientY + 20 });
      b.pointer("pointerup", { clientX: corner.clientX + 20, clientY: corner.clientY + 20 });
      expect(matrixOf(shapeOf(b.drawing, rect)).a, `zoom ${zoom}`).not.toBe(1);
    }
  });
});

describe("zoom gestures", () => {
  it("goes up to max, and integrates maxZoom with the max the gestures carry", () => {
    const { drawing } = setup({ zoom: zoomGestures({ max: 3 }) });
    expect(drawing.view.maxZoom).toBe(8);
    drawing.changeCanvas({ zoom: 20 });
    expect(drawing.view.zoom).toBe(8);

    const high = setup({ zoom: zoomGestures({ max: 16 }) });
    expect(high.drawing.view.maxZoom).toBe(16);
    high.drawing.changeCanvas({ zoom: 40 });
    expect(high.drawing.view.zoom).toBe(16);

    const explicit = setup({ maxZoom: 12, zoom: zoomGestures() });
    expect(explicit.drawing.view.maxZoom).toBe(12);
    explicit.drawing.changeCanvas({ zoom: 40 });
    expect(explicit.drawing.view.zoom).toBe(12);
  });

  it("without them, Ctrl + wheel is left to the page", () => {
    const { drawing, wheel } = setup();
    expect(wheel(clientOf(400, 300), { deltaY: -100, ctrlKey: true })).toBe(true);
    expect(drawing.view.zoom).toBe(1);
  });

  it("with them, Ctrl + wheel zooms, the wheel scrolls only while the view shows part of the drawing, and destroy() takes them away", () => {
    const { drawing, wheel } = setup({ zoom: zoomGestures() });
    expect(wheel(clientOf(400, 300), { deltaY: -100, ctrlKey: true })).toBe(false);
    expect(drawing.view.zoom).toBeGreaterThan(1);
    expect(wheel(clientOf(400, 300), { deltaY: 40 })).toBe(false);
    drawing.changeCanvas({ zoom: 1 });
    expect(wheel(clientOf(400, 300), { deltaY: 40 })).toBe(true);
    drawing.destroy();
    drawing.changeCanvas({ zoom: 1 });
    expect(wheel(clientOf(400, 300), { deltaY: -100, ctrlKey: true })).toBe(true);
    expect(drawing.view.zoom).toBe(1);
  });

  it("a second finger cancels the line the first one started, and the two fingers zoom", () => {
    const b = setup({ zoom: zoomGestures(), tool: penTool() });
    b.fire("pointerdown", [100, 100], finger(1, true));
    b.fire("pointermove", [150, 120], finger(1, true));
    expect(b.drawing.active).toBe(true);
    b.fire("pointerdown", [300, 300], finger(2, false));
    expect(b.drawing.active).toBe(false);
    b.fire("pointerup", [300, 300], finger(2, false));
    b.fire("pointerup", [150, 120], finger(1, true));
    expect(b.drawing.shapes).toHaveLength(0);
    expect(b.drawing.canUndo).toBe(false);
  });
});

describe("fit", () => {
  const WIDE = 640;
  const HIGH = 400;
  const TALL = { width: 1280, height: 5000 };
  const UNITS_PER_CSS_PX = TALL.width / WIDE;
  const SHOWN_HEIGHT = HIGH * UNITS_PER_CSS_PX;
  const at = (x: number, y: number) => ({ clientX: LEFT + x, clientY: TOP + y });

  function fitSetup(options: DrawOptions = {}, { width = WIDE, height = HIGH } = {}) {
    const canvas = newCanvas(`width:${width}px;height:${height}px`);
    const b = board({ ...TALL, fit: "width", ...options }, canvas);
    const events = trackEvents(b.drawing);
    const pointAt = (client: { clientX: number; clientY: number }) => {
      const { x, y } = b.drawing.pointOf(new MouseEvent("pointermove", client));
      return { x, y };
    };
    const top = () => pointAt(at(0, 0)).y;
    const pointer = (type: string, client: { clientX: number; clientY: number }) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          ...client,
        }),
      );
    return { ...b, canvas, events, pointAt, top, pointer };
  }

  describe('fit: "width"', () => {
    it("shows the width of the drawing across the canvas, at the same scale down, with no warning", () => {
      const warn = vi.spyOn(console, "warn");
      later(() => warn.mockRestore());
      const { drawing, pointAt } = fitSetup();
      expect(drawing.view.fit).toBe("width");
      expect(pointAt(at(10, 10))).toEqual(near(20, 20));
      expect(pointAt(at(WIDE, HIGH))).toEqual(near(TALL.width, SHOWN_HEIGHT));
      expect(warn).not.toHaveBeenCalled();
    });

    it("scrolls down with scrollBy, and stops at the bottom of the drawing", () => {
      const { drawing, pointAt, top, events } = fitSetup();
      drawing.changeCanvas({ scrollBy: { x: 0, y: 300 } });
      expect(pointAt(at(10, 10))).toEqual(near(20, 620));
      expect(events).toEqual(["zoom"]);
      drawing.changeCanvas({ scrollBy: { x: 0, y: 100_000 } });
      expect(top()).toBeCloseTo(TALL.height - SHOWN_HEIGHT, 6);
      expect(pointAt(at(0, HIGH)).y).toBeCloseTo(TALL.height, 6);
      drawing.changeCanvas({ scrollBy: { x: 0, y: -100_000 } });
      expect(top()).toBe(0);
    });

    it("does not scroll sideways at zoom 1, and zooms in around the middle of the view", () => {
      const { drawing, pointAt } = fitSetup();
      drawing.changeCanvas({ scrollBy: { x: 300, y: 0 } });
      expect(pointAt(at(0, 0))).toEqual(near(0, 0));
      drawing.changeCanvas({ scrollBy: { x: 0, y: 1000 } });
      const middle = pointAt(at(WIDE / 2, HIGH / 2));
      drawing.changeCanvas({ zoom: 2 });
      expect(pointAt(at(WIDE / 2, HIGH / 2))).toEqual(near(middle.x, middle.y));
      expect(pointAt(at(10, 10)).x - pointAt(at(0, 0)).x).toBeCloseTo(10, 6);
      expect(pointAt(at(10, 10)).y - pointAt(at(0, 0)).y).toBeCloseTo(10, 6);
    });

    it("draws a line where the pointer is, after scrolling", () => {
      const { drawing, pointer } = fitSetup({ tool: penTool() });
      drawing.changeCanvas({ scrollBy: { x: 0, y: 1000 } });
      pointer("pointerdown", at(100, 100));
      pointer("pointermove", at(150, 120));
      pointer("pointerup", at(200, 140));
      const d = drawing.shapes[0]?.d;
      expect(d).toMatch(/^M200 2200/);
      expect(endOf(d)).toEqual([400, 2280]);
    });

    it("keeps a drawing shorter than the canvas at the top, and draws nothing below it", async () => {
      const { canvas } = fitSetup({ width: 1280, height: 400, background: "#e03131" });
      await new Promise((r) => requestAnimationFrame(r));
      const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
      const k = canvas.width / WIDE;
      const pixel = (x: number, y: number) => [
        ...ctx.getImageData(Math.floor(x * k), Math.floor(y * k), 1, 1).data,
      ];
      expect(pixel(10, 10)).toEqual([224, 49, 49, 255]);
      expect(pixel(10, 300)).toEqual([0, 0, 0, 0]);
    });

    it("the wheel scrolls the view at zoom 1 when the drawing is taller than the canvas", () => {
      const { canvas, top } = fitSetup({ zoom: zoomGestures() });
      const wheel = new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        ...at(100, 100),
        deltaY: 120,
      });
      canvas.dispatchEvent(wheel);
      expect(wheel.defaultPrevented).toBe(true);
      expect(top()).toBeCloseTo(240, 6);
    });

    it("leaves the wheel to the page when the drawing fits", () => {
      const { canvas } = fitSetup({ width: 1280, height: 600, zoom: zoomGestures() });
      const wheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 120 });
      canvas.dispatchEvent(wheel);
      expect(wheel.defaultPrevented).toBe(false);
    });
  });

  describe("fit: { width }", () => {
    const size = { width: 400, height: 300 };
    const fit = { width: 1000 };

    it('matches "width" in coordinates and rendered pixels when given the drawing width', async () => {
      const take = async (mode: DrawOptions["fit"]) => {
        const { canvas, drawing, pointAt } = fitSetup({ fit: mode, background: "#fff" });
        drawing.changeCanvas({ scrollBy: { x: 0, y: 200 } });
        drawing.changeCanvas({ zoom: 2 });
        const point = pointAt(at(100, 100));
        addShape(drawing, `M${point.x - 20} ${point.y}h40`, {
          strokeStyle: "#e03131",
          lineWidth: 6,
        });
        await new Promise((r) => requestAnimationFrame(r));
        const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
        const x = Math.floor((100 * canvas.width) / WIDE);
        const y = Math.floor((100 * canvas.height) / HIGH);
        return { point, pixel: [...ctx.getImageData(x, y, 1, 1).data] };
      };
      const standard = await take("width");
      expect(standard.pixel).toEqual([224, 49, 49, 255]);
      expect(await take({ width: TALL.width })).toEqual(standard);
    });

    it("pans on both axes, clamps at the edges, and draws in drawing coordinates", () => {
      const { drawing, pointAt, pointer, events } = fitSetup(
        { width: 2000, height: 3000, fit, tool: penTool() },
        size,
      );
      expect(drawing.view.fit).toEqual(fit);
      drawing.changeCanvas({ fit: { width: 1000 } });
      expect(events).toEqual([]);
      expect(pointAt(at(0, 0))).toEqual(near(0, 0));
      expect(pointAt(at(400, 300))).toEqual(near(1000, 750));
      drawing.changeCanvas({ scrollBy: { x: 400, y: 300 } });
      expect(pointAt(at(0, 0))).toEqual(near(1000, 750));
      drawing.changeCanvas({ scrollBy: { x: 9999, y: 9999 } });
      expect(pointAt(at(0, 0))).toEqual(near(1000, 2250));
      const middle = pointAt(at(200, 150));
      drawing.changeCanvas({ zoom: 2 });
      expect(pointAt(at(200, 150))).toEqual(near(middle.x, middle.y));
      drawing.changeCanvas({ zoom: 1 });
      pointer("pointerdown", at(300, 200));
      pointer("pointermove", at(350, 220));
      pointer("pointerup", at(380, 240));
      const d = drawing.shapes[0]?.d;
      expect(d).toMatch(/^M1750 2750/);
      expect(endOf(d)).toEqual([1950, 2850]);
    });

    it("scrolls horizontally at zoom 1 with wheel deltaX and Shift + wheel", () => {
      const { canvas, pointAt } = fitSetup(
        { width: 2000, height: 300, fit, zoom: zoomGestures() },
        size,
      );
      for (const init of [{ deltaX: 40 }, { deltaY: 40, shiftKey: true }]) {
        const wheel = new WheelEvent("wheel", { cancelable: true, ...at(100, 100), ...init });
        canvas.dispatchEvent(wheel);
        expect(wheel.defaultPrevented).toBe(true);
      }
      expect(pointAt(at(0, 0))).toEqual(near(200, 0));
    });

    it("keeps a smaller drawing at the top left with empty space outside it", async () => {
      const { canvas, drawing, events, pointAt } = fitSetup(
        { width: 500, height: 300, fit, background: "#e03131" },
        size,
      );
      drawing.changeCanvas({ scrollBy: { x: 400, y: 300 } });
      expect(events).toEqual([]);
      expect(pointAt(at(0, 0))).toEqual(near(0, 0));
      await new Promise((r) => requestAnimationFrame(r));
      const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
      const pixel = (x: number, y: number) => [
        ...ctx.getImageData(Math.floor(canvas.width * x), Math.floor(canvas.height * y), 1, 1).data,
      ];
      expect(pixel(0.25, 0.2)).toEqual([224, 49, 49, 255]);
      expect(pixel(0.75, 0.2)).toEqual([0, 0, 0, 0]);
      expect(pixel(0.25, 0.6)).toEqual([0, 0, 0, 0]);
    });

    it("rejects non-positive and non-finite widths, and wrong shapes", () => {
      const { drawing } = fitSetup({ fit });
      for (const width of [0, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(() => {
          drawing.changeCanvas({ fit: { width } });
        }).toThrow(RangeError);
        expect(() => fitSetup({ fit: { width } })).toThrow(RangeError);
      }
      for (const invalid of [{}, { width: "1000" }, "cover"]) {
        expect(() => fitSetup({ fit: invalid as DrawOptions["fit"] })).toThrow(TypeError);
      }
      expect(drawing.view.fit).toEqual(fit);
    });
  });

  describe("changeCanvas({ fit })", () => {
    it('is "contain" by default, as before', () => {
      const { drawing, pointAt } = fitSetup({ fit: undefined, width: 1280, height: 800 });
      expect(drawing.view.fit).toBe("contain");
      expect(pointAt(at(10, 10))).toEqual(near(20, 20));
    });

    it("changes only the view: toJSON stays, undo works, and it is one call of onChange", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      later(() => warn.mockRestore());
      const { drawing, events, top } = fitSetup({ fit: "contain" });
      addShape(drawing, "M100 100L700 4500", { strokeStyle: "#e03131", lineWidth: 6 });
      const json = JSON.stringify(drawing);
      events.length = 0;
      drawing.changeCanvas({ fit: "width" });
      expect(events).toEqual(["zoom"]);
      drawing.changeCanvas({ fit: "width" });
      expect(events).toEqual(["zoom"]);
      drawing.changeCanvas({ scrollBy: { x: 0, y: 100_000 } });
      expect(top()).toBeCloseTo(TALL.height - SHOWN_HEIGHT, 6);
      drawing.changeCanvas({ fit: "contain" });
      expect(top()).toBe(0);
      expect(JSON.stringify(drawing)).toBe(json);
      expect(drawing.canUndo).toBe(true);
      drawing.undo();
      expect(drawing.shapes).toHaveLength(0);
      expect(events.filter((e) => e === "change")).toEqual(["change"]);
    });

    it("throws TypeError for anything else, and keeps the fit", () => {
      const { drawing } = fitSetup();
      expect(() => {
        drawing.changeCanvas({ fit: "cover" as "width" });
      }).toThrow(TypeError);
      expect(drawing.view.fit).toBe("width");
      expect(() => fitSetup({ fit: "height" as "width" })).toThrow(TypeError);
    });

    it("keeps the view inside the drawing when the canvas grows", async () => {
      const { canvas, drawing, top } = fitSetup();
      drawing.changeCanvas({ scrollBy: { x: 0, y: 100_000 } });
      canvas.style.height = `${HIGH * 2}px`;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      expect(top()).toBeCloseTo(TALL.height - SHOWN_HEIGHT * 2, 6);
    });
  });
});
// 時間を測るための一時的な行
