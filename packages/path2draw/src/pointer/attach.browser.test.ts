import { afterEach, describe, expect, it, vi } from "vitest";
import {
  boxTool,
  draftTool,
  eraseTool,
  type FakeTool,
  pickTool,
  recordTool,
  segmentTool,
  strokeTool,
} from "../../testing/draw-tools.ts";
import { stubEncoder } from "../../testing/encoder.ts";
import { fakeStore, type Scene, type Shape } from "../../testing/fake-store.ts";
import fixture from "../../testing/fixtures/drawing-schema-1.json" with { type: "json" };
import type { Drag, Env, Sample } from "../../testing/tool.ts";
import { isValidationError } from "../../testing/validation-error.ts";
import {
  attachDrawingToStore,
  type Drawing,
  type DrawingData,
  type DrawOptions,
  draw,
  type PathStyle,
} from "./attach.ts";
// colocation-ignore: verify that draw enables the real wheel gestures for a horizontally scrollable view
import { zoomGestures } from "./zoom.ts";

type Tool = NonNullable<Drawing["tool"]>;
type Store = Parameters<typeof attachDrawingToStore>[1];
const asTool = (tool: FakeTool): Tool => tool as unknown as Tool;

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const f of cleanup.splice(0).reverse()) f();
});

/** The canvas of the README's quick start: 800 × 600 scene, shown at 400 × 300 CSS px. */
function page() {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:fixed;left:20px;top:30px;width:400px;aspect-ratio:800/600";
  document.body.append(canvas);
  cleanup.push(() => canvas.remove());
  return canvas;
}

function fire(canvas: HTMLCanvasElement, type: string, x: number, y: number): void {
  // (x, y) are scene coordinates; the canvas shows the scene at half size
  canvas.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      isPrimary: true,
      pointerType: "mouse",
      button: 0,
      clientX: 20 + x / 2,
      clientY: 30 + y / 2,
    }),
  );
}

function drag(canvas: HTMLCanvasElement, points: readonly (readonly [number, number])[]): void {
  const [first, ...rest] = points;
  if (!first) return;
  fire(canvas, "pointerdown", ...first);
  for (const p of rest) fire(canvas, "pointermove", ...p);
  const last = points.at(-1) ?? first;
  fire(canvas, "pointerup", ...last);
}

/** Records, on each redraw, whether anything is painted around the scene point (x, y) */
function probe(canvas: HTMLCanvasElement, x: number, y: number) {
  const seen: boolean[] = [];
  const afterDraw = (ctx: CanvasRenderingContext2D): void => {
    const k = canvas.width / 800;
    const data = ctx.getImageData(Math.round(x * k) - 1, Math.round(y * k) - 1, 3, 3).data;
    seen.push(data.some((v, i) => i % 4 === 3 && v > 0));
  };
  return { seen, afterDraw };
}

const shapeCount = (scene: Scene) => Object.keys(scene.shapes).length;

const PEN = { strokeStyle: "#111", lineWidth: 4 };

describe("draw", () => {
  it("the README quick start: draw, undo, then erase", () => {
    const canvas = page();
    const store = fakeStore([], { width: 800, height: 600 });
    const drawing = attachDrawingToStore(canvas, store as unknown as Store, {
      tool: asTool(strokeTool(PEN)),
    });
    cleanup.push(() => drawing.destroy());

    drag(canvas, [
      [100, 100],
      [200, 150],
      [300, 100],
    ]);
    expect(shapeCount(store.getScene())).toBe(1);
    expect(store.steps).toHaveLength(1);

    store.undo();
    expect(shapeCount(store.getScene())).toBe(0);

    drawing.tool = asTool(strokeTool(PEN));
    drag(canvas, [
      [100, 100],
      [200, 150],
      [300, 100],
    ]);
    expect(shapeCount(store.getScene())).toBe(1);

    drawing.tool = asTool(eraseTool(8));
    drag(canvas, [
      [90, 100],
      [150, 120],
      [210, 150],
    ]);
    expect(shapeCount(store.getScene())).toBe(0);
    store.undo();
    expect(shapeCount(store.getScene())).toBe(1);

    const json = JSON.stringify(store.getScene());
    expect(JSON.parse(json).shapes).toBeTypeOf("object");
  });

  it('the README "Writing your own tool" example works', () => {
    const circleTool = (color: string): Tool => {
      const make = (start: Sample, { store, setDraft }: Env): Drag => {
        const circle = (x: number, y: number) => {
          const r = Math.hypot(x - start.x, y - start.y);
          const [cx, cy] = [start.x, start.y];
          return {
            op: "put" as const,
            shape: {
              type: "path" as const,
              id: "circle",
              z: "a1",
              d: `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}`,
              style: { strokeStyle: color, lineWidth: 2 },
            },
          };
        };
        return {
          move(samples) {
            const last = samples.at(-1);
            if (last) setDraft([circle(last.x, last.y)]);
          },
          end(sample) {
            const step = store.beginStep();
            store.apply(circle(sample.x, sample.y));
            step.commit();
          },
        };
      };
      return Object.assign(make, {}) as unknown as Tool;
    };

    const canvas = page();
    const store = fakeStore([], { width: 800, height: 600 });
    const { seen, afterDraw } = probe(canvas, 260, 200);
    const drawing = attachDrawingToStore(canvas, store as unknown as Store, {
      tool: circleTool("#c33"),
      afterDraw,
    });
    cleanup.push(() => drawing.destroy());

    fire(canvas, "pointerdown", 200, 200);
    fire(canvas, "pointermove", 260, 200);
    // Shown in the draft, not yet in the scene
    drawing.redraw();
    expect(shapeCount(store.getScene())).toBe(0);
    expect(seen.at(-1)).toBe(true);
    fire(canvas, "pointerup", 260, 200);
    expect(shapeCount(store.getScene())).toBe(1);
    drawing.redraw();
    expect(seen.at(-1)).toBe(true);
    store.undo();
    expect(shapeCount(store.getScene())).toBe(0);
  });

  it("changing drawing.tool in the middle of a drag leaves nothing in the store or the history", () => {
    const canvas = page();
    const store = fakeStore([], { width: 800, height: 600 });
    const drawing = attachDrawingToStore(canvas, store as unknown as Store, {
      tool: asTool(strokeTool(PEN)),
    });
    cleanup.push(() => drawing.destroy());

    fire(canvas, "pointerdown", 100, 100);
    fire(canvas, "pointermove", 200, 150);
    expect(drawing.active).toBe(true);
    expect(shapeCount(store.getScene())).toBe(1);

    drawing.tool = asTool(eraseTool(8));
    expect(drawing.active).toBe(false);
    expect(shapeCount(store.getScene())).toBe(0);
    expect(store.steps).toHaveLength(0);

    // The rest of the old drag does nothing
    fire(canvas, "pointermove", 300, 150);
    fire(canvas, "pointerup", 300, 150);
    expect(shapeCount(store.getScene())).toBe(0);
    expect(store.steps).toHaveLength(0);
  });

  it("cancel() cancels the drag, and a draft goes away with it", () => {
    const canvas = page();
    const store = fakeStore(
      [
        {
          type: "stroke",
          id: "a",
          z: "a1",
          points: [100, 100, 300, 100],
          style: { strokeStyle: "#000", lineWidth: 4 },
        },
      ],
      { width: 800, height: 600 },
    );
    const { seen, afterDraw } = probe(canvas, 200, 100);
    const drawing = attachDrawingToStore(canvas, store as unknown as Store, {
      tool: asTool(eraseTool(8)),
      afterDraw,
    });
    cleanup.push(() => drawing.destroy());

    fire(canvas, "pointerdown", 150, 100);
    drawing.redraw();
    expect(seen.at(-1)).toBe(false);
    drawing.cancel();
    drawing.redraw();
    expect(seen.at(-1)).toBe(true);
    expect(shapeCount(store.getScene())).toBe(1);
  });

  it("a null tool only displays", () => {
    const canvas = page();
    const store = fakeStore([], { width: 800, height: 600 });
    const drawing = attachDrawingToStore(canvas, store as unknown as Store);
    cleanup.push(() => drawing.destroy());
    drag(canvas, [
      [100, 100],
      [200, 200],
    ]);
    expect(drawing.tool).toBeNull();
    expect(shapeCount(store.getScene())).toBe(0);
  });

  it("sizes the canvas from its CSS size and the pixel ratio, and sets touch-action", async () => {
    const canvas = page();
    const store = fakeStore([], { width: 800, height: 600 });
    const drawing = attachDrawingToStore(canvas, store as unknown as Store, { maxPixelRatio: 1 });
    cleanup.push(() => drawing.destroy());
    expect(canvas.width).toBe(400);
    expect(canvas.height).toBe(300);
    expect(canvas.style.touchAction).toBe("none");

    canvas.style.width = "200px";
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(canvas.width).toBe(200);
    expect(canvas.height).toBe(150);
  });

  it("redraws when the store changes, once per frame", async () => {
    const canvas = page();
    const store = fakeStore([], { width: 800, height: 600 });
    let draws = 0;
    const drawing = attachDrawingToStore(canvas, store as unknown as Store, {
      afterDraw: () => draws++,
    });
    cleanup.push(() => drawing.destroy());
    const before = draws;
    for (const id of ["a", "b", "c"]) {
      store.apply({
        op: "put",
        shape: {
          type: "stroke",
          id,
          z: `${id}1`,
          points: [0, 0, 1, 1],
          style: { strokeStyle: "#000", lineWidth: 1 },
        },
      });
    }
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    expect(draws - before).toBe(1);
  });

  it("destroy removes the listeners and cancels a drag in progress", () => {
    const canvas = page();
    const store = fakeStore([], { width: 800, height: 600 });
    const drawing: Drawing = attachDrawingToStore(canvas, store as unknown as Store, {
      tool: asTool(strokeTool(PEN)),
    });
    fire(canvas, "pointerdown", 100, 100);
    expect(shapeCount(store.getScene())).toBe(1);
    drawing.destroy();
    expect(shapeCount(store.getScene())).toBe(0);
    expect(store.steps).toHaveLength(0);
    drag(canvas, [
      [100, 100],
      [200, 200],
    ]);
    expect(shapeCount(store.getScene())).toBe(0);
  });
});

describe("draw with width and height", () => {
  const line = [
    [100, 100],
    [200, 150],
    [300, 100],
  ] as const;

  function blank() {
    const canvas = page();
    const drawing = draw(canvas, {
      width: 800,
      height: 600,
      tool: asTool(strokeTool(PEN)),
    });
    cleanup.push(() => drawing.destroy());
    return { canvas, drawing };
  }

  it("draws a line, undoes it and redoes it, and says what can be undone", () => {
    const { canvas, drawing } = blank();
    expect(drawing).toBeInstanceOf(EventTarget);
    expect([drawing.width, drawing.height]).toEqual([800, 600]);
    expect([drawing.canUndo, drawing.canRedo]).toEqual([false, false]);
    expect(drawing.toSVG()).not.toContain("<path");

    drag(canvas, line);
    expect([drawing.canUndo, drawing.canRedo]).toEqual([true, false]);
    const drawn = drawing.toSVG();
    expect(drawn).toContain("<");
    expect(drawn).toMatch(/<(path|polyline)/);

    drawing.undo();
    expect([drawing.canUndo, drawing.canRedo]).toEqual([false, true]);
    expect(drawing.toSVG()).not.toMatch(/<(path|polyline)/);

    drawing.redo();
    expect([drawing.canUndo, drawing.canRedo]).toEqual([true, false]);
    expect(drawing.toSVG()).toBe(drawn);
  });

  it('fires "change" after a stroke, undo and redo, but not for a draft', () => {
    const canvas = page();
    const drafting = asTool(
      draftTool((last) => [
        {
          op: "put",
          shape: {
            type: "stroke",
            id: "draft",
            z: "a1",
            points: [0, 0, last.x, last.y],
            style: { strokeStyle: "#000", lineWidth: 2 },
          },
        },
      ]),
    );
    const drawing = draw(canvas, { width: 800, height: 600, tool: drafting });
    cleanup.push(() => drawing.destroy());
    let changes = 0;
    drawing.addEventListener("change", (e) => {
      expect(e.type).toBe("change");
      changes++;
    });

    fire(canvas, "pointerdown", 100, 100);
    fire(canvas, "pointermove", 200, 200);
    fire(canvas, "pointermove", 300, 300);
    expect(changes).toBe(0);
    fire(canvas, "pointerup", 300, 300);
    expect(changes).toBe(0);

    drawing.tool = asTool(strokeTool(PEN));
    drag(canvas, line);
    expect(changes).toBeGreaterThan(0);
    const afterStroke = changes;
    drawing.undo();
    expect(changes).toBe(afterStroke + 1);
    drawing.redo();
    expect(changes).toBe(afterStroke + 2);
  });

  it("watch calls the listener at once and after every change, until it is stopped", () => {
    const { canvas, drawing } = blank();
    const seen: boolean[][] = [];
    const stop = drawing.watch(() => seen.push([drawing.canUndo, drawing.canRedo]));
    expect(seen).toEqual([[false, false]]);

    drag(canvas, line);
    expect(seen.at(-1)).toEqual([true, false]);
    drawing.undo();
    expect(seen.at(-1)).toEqual([false, true]);
    drawing.redo();
    expect(seen.at(-1)).toEqual([true, false]);

    const calls = seen.length;
    drawing.preview("M0 0L10 10", { strokeStyle: "#000" });
    expect(seen.length).toBe(calls);

    stop();
    drawing.undo();
    expect(seen.length).toBe(calls);
  });

  it("watch: two watches with one function are independent, and destroy stops them", () => {
    const { drawing } = blank();
    let calls = 0;
    const listener = () => calls++;
    const stopFirst = drawing.watch(listener);
    drawing.watch(listener);
    expect(calls).toBe(2);

    drawing.add("M0 0L10 10", { strokeStyle: "#000" });
    expect(calls).toBe(4);
    stopFirst();
    drawing.add("M0 0L20 20", { strokeStyle: "#000" });
    expect(calls).toBe(5);

    drawing.destroy();
    drawing.undo();
    expect(calls).toBe(5);
  });

  it("watch: a listener that throws on the first call is not kept", () => {
    const { drawing } = blank();
    let calls = 0;
    expect(() =>
      drawing.watch(() => {
        calls++;
        throw new Error("boom");
      }),
    ).toThrow("boom");
    drawing.add("M0 0L10 10", { strokeStyle: "#000" });
    expect(calls).toBe(1);
  });

  it("without width and height, the drawing takes the canvas's CSS size", () => {
    const canvas = document.createElement("canvas");
    canvas.style.cssText =
      "position:fixed;left:0;top:0;width:400px;height:300px;padding:5px;border:2px solid";
    document.body.append(canvas);
    cleanup.push(() => canvas.remove());
    const drawing = draw(canvas);
    cleanup.push(() => drawing.destroy());
    expect([drawing.width, drawing.height]).toEqual([400, 300]);
  });

  it("takes the CSS size only for the side that is left out", () => {
    const canvas = page();
    const drawing = draw(canvas, { width: 800 });
    cleanup.push(() => drawing.destroy());
    expect([drawing.width, drawing.height]).toEqual([800, 300]);
  });

  it("throws TypeError without a size when the canvas has no CSS size", () => {
    const detached = document.createElement("canvas");
    expect(() => draw(detached)).toThrow(TypeError);
    const hidden = page();
    hidden.style.display = "none";
    expect(() => draw(hidden, { width: 800 })).toThrow(
      /give the canvas a CSS size, or pass `width` and `height`/,
    );
    expect(hidden.style.touchAction).toBe("");
  });

  it("a store without undo gives canUndo false, and undo() does nothing", () => {
    const canvas = page();
    const { undo: _undo, ...bare } = fakeStore([], { width: 800, height: 600 });
    const drawing = attachDrawingToStore(canvas, bare as unknown as Store, {
      tool: asTool(strokeTool(PEN)),
    });
    cleanup.push(() => drawing.destroy());
    drag(canvas, line);
    expect([drawing.canUndo, drawing.canRedo]).toEqual([false, false]);
    expect(() => drawing.undo()).not.toThrow();
    expect(() => drawing.redo()).not.toThrow();
    expect(shapeCount(bare.getScene())).toBe(1);
  });

  it("pointOf gives the point in the drawing when the CSS size differs", () => {
    const { canvas, drawing } = blank();
    const event = new PointerEvent("pointermove", { clientX: 20 + 100, clientY: 30 + 75 });
    const p = drawing.pointOf(event);
    expect(p).toBeInstanceOf(DOMPoint);
    expect([p.x, p.y]).toEqual([200, 150]);
    expect(canvas.clientWidth).toBe(400);
  });

  it("toBlob hands the drawing over as PNG at its size, and passes the options on", async () => {
    const { canvas, drawing } = blank();
    drag(canvas, line);
    const encoded = stubEncoder();
    await drawing.toBlob();
    await drawing.toBlob({ type: "image/jpeg", quality: 0.9, scale: 2 });
    const [png, jpeg] = encoded;
    expect([png?.type, png?.raster.width, png?.raster.height]).toEqual(["image/png", 800, 600]);
    expect(png?.pixel(100, 100)[3]).toBeGreaterThan(0);
    expect(png?.pixel(100, 300)).toEqual([0, 0, 0, 0]);
    expect([jpeg?.type, jpeg?.quality, jpeg?.raster.width]).toEqual(["image/jpeg", 0.9, 1600]);
  });

  it("validates draw options eagerly with consistent TypeError / RangeError", () => {
    const canvas = page();
    for (const bad of [
      { width: -1 },
      { width: 0 },
      { width: Number.POSITIVE_INFINITY },
      { height: Number.NaN },
      { background: "a".repeat(201) },
      { historyLimit: -1 },
      { historyLimit: Number.NaN },
      { maxPixelRatio: 0 },
      { maxPixelRatio: -1 },
      { maxPixelRatio: Number.NaN },
      { maxZoom: 0.5 },
      { maxZoom: Number.POSITIVE_INFINITY },
    ]) {
      expect(() => draw(canvas, { width: 800, height: 600, ...bad }), JSON.stringify(bad)).toThrow(
        RangeError,
      );
    }
    for (const bad of [
      { width: "800" as never },
      { height: null as never },
      { background: 123 as never },
      { historyLimit: "10" as never },
      { maxPixelRatio: "2" as never },
      { maxZoom: "8" as never },
    ]) {
      expect(() => draw(canvas, { width: 800, height: 600, ...bad }), JSON.stringify(bad)).toThrow(
        TypeError,
      );
    }
    expect(canvas.style.touchAction).toBe("");
  });

  it("pointOf accepts a plain { clientX, clientY } object without a MouseEvent cast", () => {
    const { drawing } = blank();
    const p = drawing.pointOf({ clientX: 20 + 100, clientY: 30 + 75 });
    expect([p.x, p.y]).toEqual([200, 150]);
  });

  it("finishTool asks the tool to finish, and says whether it had anything to finish", () => {
    const { canvas, drawing } = blank();
    expect(drawing.finishTool()).toBe(false);
    drawing.tool = null;
    expect(drawing.finishTool()).toBe(false);

    let open = false;
    const base = segmentTool();
    const continuing = Object.assign(
      (first: Sample, env: Env) => {
        open = true;
        return base(first, env);
      },
      {
        finish() {
          const was = open;
          open = false;
          return was;
        },
      },
    );
    drawing.tool = continuing as unknown as Tool;
    expect(drawing.finishTool()).toBe(false);
    drag(canvas, [
      [100, 100],
      [200, 100],
    ]);
    expect(drawing.paths).toHaveLength(1);
    expect(drawing.finishTool()).toBe(true);
    expect(drawing.finishTool()).toBe(false);
    drag(canvas, [
      [100, 200],
      [200, 200],
    ]);
    expect(drawing.paths).toHaveLength(2);
  });

  it("throws structured ValidationError with code and 0-based offset for invalid path data", () => {
    const { drawing } = blank();
    let caught: unknown;
    try {
      drawing.add("M10 10L20 x");
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(Error);
    expect(caught).toMatchObject({ name: "ValidationError" });
    const { issues, message } = caught as { issues: unknown[]; message: string };
    expect(issues[0]).toEqual({
      path: "d",
      code: "invalid_path",
      offset: 10,
      message: "a number is required",
    });
    expect(message).toContain("at character 11 of 11");
  });

  it("defensively copies style and lineDash in add() and preview()", () => {
    const { canvas, drawing } = blank();
    const dash = [6, 3];
    const style = { strokeStyle: "#112233", lineWidth: 4, lineDash: dash };
    const added = drawing.add("M10 10L50 50", style);

    style.strokeStyle = "#ff0000";
    style.lineWidth = 20;
    dash.push(10);

    expect(drawing.get(added)?.style).toEqual({
      strokeStyle: "#112233",
      lineWidth: 4,
      lineDash: [6, 3],
    });
    expect(drawing.toSVG()).toContain("#112233");
    expect(drawing.toSVG()).not.toContain("#ff0000");

    drawing.undo();
    drawing.redo();
    expect(drawing.get(added)?.style).toEqual({
      strokeStyle: "#112233",
      lineWidth: 4,
      lineDash: [6, 3],
    });

    const previewDash = [4, 4];
    const previewStyle = { strokeStyle: "#00aa00", lineDash: previewDash };
    drawing.preview("M20 20L60 60", previewStyle);
    previewStyle.strokeStyle = "#0000ff";
    previewDash[0] = 99;
    drawing.redraw();

    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("cannot get a 2d context");
    const hitGreen = (x: number, y: number) => {
      const data = ctx.getImageData(x, y, 1, 1).data;
      return (data[1] ?? 0) > (data[2] ?? 0);
    };
    const k = canvas.width / 800;
    expect(hitGreen(Math.round(20 * k), Math.round(20 * k))).toBe(true);
  });

  it("rejects attaching a second drawing to the same canvas until destroy() is called", () => {
    const { canvas, drawing } = blank();
    expect(() => draw(canvas, { width: 800, height: 600 })).toThrow(/destroy/);
    drawing.destroy();
    const next = draw(canvas, { width: 800, height: 600 });
    cleanup.push(() => next.destroy());
    expect(next.width).toBe(800);
  });

  it("treats mutations, setters, and events as safe no-ops after destroy()", () => {
    const { drawing } = blank();
    const shape = drawing.add("M10 10L50 50", { strokeStyle: "#000", lineWidth: 2 });
    drawing.add("M20 20L60 60", { strokeStyle: "#000", lineWidth: 2 });
    drawing.select(shape);

    let changes = 0;
    let selects = 0;
    let zooms = 0;
    drawing.addEventListener("change", () => {
      changes += 1;
    });
    drawing.addEventListener("select", () => {
      selects += 1;
    });
    drawing.addEventListener("zoom", () => {
      zooms += 1;
    });

    drawing.destroy();
    const snapshot = JSON.stringify(drawing.toJSON());

    expect(drawing.active).toBe(false);
    drawing.tool = asTool(segmentTool());
    drawing.color = "#ff0000";
    drawing.lineWidth = 10;
    drawing.fit = "width";
    drawing.zoom = 2;
    drawing.zoomAt(3, 100, 100);
    drawing.panBy(20, 20);
    drawing.undo();
    drawing.redo();
    expect(drawing.add("M0 0L10 10")).toBeInstanceOf(Path2D);
    expect(drawing.remove(shape)).toBe(false);
    expect(drawing.update(shape, { style: { strokeStyle: "#ff0000" } })).toBeUndefined();
    expect(drawing.reorder(shape, 1)).toBe(false);
    expect(drawing.select(null)).toBe(false);
    expect(drawing.finishTool()).toBe(false);
    drawing.preview("M0 0L10 10");
    drawing.cancel();
    drawing.clear();
    drawing.redraw();

    expect(JSON.stringify(drawing.toJSON())).toBe(snapshot);
    expect(changes).toBe(0);
    expect(selects).toBe(0);
    expect(zooms).toBe(0);
  });
});

describe("draw with a tool that picks", () => {
  const LEFT = 20;
  const TOP = 30;
  const WIDTH = 800;
  const HEIGHT = 600;
  const SHOWN = 400;

  interface Pointer {
    pointerType: "mouse" | "pen" | "touch";
    pointerId: number;
    isPrimary: boolean;
    button: number;
    buttons: number;
  }
  const mouse: Pointer = {
    pointerType: "mouse",
    pointerId: 1,
    isPrimary: true,
    button: 0,
    buttons: 1,
  };

  interface SavedShape {
    id: string;
    type: "stroke" | "path";
    z: string;
    style: Record<string, unknown>;
    transform?: number[];
    d?: string;
    points?: number[];
    pressures?: number[];
  }

  const saved = (drawing: Drawing) =>
    JSON.parse(JSON.stringify(drawing)) as { shapes: Record<string, SavedShape> };
  const first = (drawing: Drawing): SavedShape =>
    Object.values(saved(drawing).shapes)[0] as SavedShape;

  const LINE = {
    strokeStyle: "#111111",
    lineWidth: 4,
    lineCap: "round",
    lineJoin: "round",
  } satisfies PathStyle;

  function sceneOf(...list: Record<string, unknown>[]): DrawingData {
    return {
      schema: 1,
      width: WIDTH,
      height: HEIGHT,
      background: "#ffffff",
      shapes: Object.fromEntries(list.map((s) => [s.id, s])),
    } as DrawingData;
  }

  const strokeShape = (points: number[], more: Record<string, unknown> = {}) => ({
    id: "line",
    type: "stroke",
    z: "a1",
    points,
    style: LINE,
    ...more,
  });

  function wave(count: number): number[] {
    const points: number[] = [];
    for (let i = 0; i < count; i++) {
      points.push(60 + (680 * i) / (count - 1), 300 + 90 * Math.sin((i / (count - 1)) * 9));
    }
    return points;
  }

  const markWhenSelected =
    (x: number): NonNullable<FakeTool["overlay"]> =>
    (ctx, _scene, env) => {
      if (!env.selected?.()) return;
      ctx.fillStyle = "#0000ff";
      ctx.fillRect(x, 20, 40, 40);
    };
  const MARK_A = 700;
  const MARK_B = 600;

  type XY = readonly [number, number];

  function board(options: { data?: DrawingData; tool?: Tool | null } = {}) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = `position:fixed;left:${LEFT}px;top:${TOP}px;width:${SHOWN}px;aspect-ratio:${WIDTH}/${HEIGHT}`;
    document.body.append(canvas);
    const picked: (Path2D | null)[] = [];
    const tool =
      options.tool === undefined
        ? asTool(
            pickTool({
              onPick: (path) => picked.push(path as Path2D | null),
              overlay: markWhenSelected(MARK_A),
            }),
          )
        : options.tool;
    const drawing = draw(
      canvas,
      options.data
        ? { data: options.data, tool }
        : { width: WIDTH, height: HEIGHT, background: "#ffffff", tool },
    );
    let selectEvents = 0;
    let changeEvents = 0;
    drawing.addEventListener("select", () => {
      selectEvents += 1;
    });
    drawing.addEventListener("change", () => {
      changeEvents += 1;
    });
    cleanup.push(() => {
      drawing.destroy();
      canvas.remove();
    });

    const fire = (type: string, [x, y]: XY, who: Pointer = mouse, time?: number): PointerEvent => {
      const event = new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        ...who,
        clientX: LEFT + (x * SHOWN) / WIDTH,
        clientY: TOP + (y * SHOWN) / WIDTH,
      });
      if (time !== undefined) Object.defineProperty(event, "timeStamp", { value: time });
      canvas.dispatchEvent(event);
      return event;
    };
    const tap = (at: XY, who: Pointer = mouse): void => {
      fire("pointerdown", at, who);
      fire("pointerup", at, who);
    };
    const dragBy = (from: XY, to: XY, who: Pointer = mouse): void => {
      fire("pointerdown", from, who);
      fire("pointermove", to, who);
      fire("pointerup", to, who);
    };
    const marked = (x: number): boolean => {
      drawing.redraw();
      const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
      const k = canvas.width / WIDTH;
      const { data } = ctx.getImageData(Math.round((x + 20) * k), Math.round(40 * k), 1, 1);
      return (data[2] as number) - (data[0] as number) > 60;
    };

    return {
      canvas,
      drawing,
      picked,
      fire,
      tap,
      drag: dragBy,
      marked,
      selectEvents: () => selectEvents,
      changeEvents: () => changeEvents,
    };
  }

  const RECT = "M100 100L300 100L300 250L100 250Z";
  const RECT_STYLE = { strokeStyle: "#111111", lineWidth: 4, fillStyle: "#cccccc" };

  describe("drawing.selected, drawing.select and the select event", () => {
    it("select takes a Path2D of the drawing or null, and says false for any other", () => {
      const b = board();
      const rect = b.drawing.add(RECT, RECT_STYLE);
      const line = b.drawing.add("M400 400L700 400", LINE);
      expect(b.drawing.selected).toBeNull();

      expect(b.drawing.select(rect)).toBe(true);
      expect(b.drawing.selected).toBe(rect);
      expect(b.selectEvents()).toBe(1);
      expect(b.marked(MARK_A)).toBe(true);

      expect(b.drawing.select(rect)).toBe(true);
      expect(b.selectEvents()).toBe(1);

      expect(b.drawing.select(new Path2D(RECT))).toBe(false);
      expect(b.drawing.selected).toBe(rect);
      expect(b.selectEvents()).toBe(1);

      expect(b.drawing.select(line)).toBe(true);
      expect(b.drawing.selected).toBe(line);
      expect(b.drawing.select(null)).toBe(true);
      expect(b.drawing.selected).toBeNull();
      expect(b.selectEvents()).toBe(3);
      expect(b.drawing.canUndo).toBe(true);
      expect(b.picked).toEqual([]);
    });

    it("is null once the selected shape is removed, by remove, clear or an undo; the undo of that brings it back", () => {
      const b = board();
      const rect = b.drawing.add(RECT, RECT_STYLE);
      b.drawing.select(rect);

      b.drawing.remove(rect);
      expect(b.drawing.selected).toBeNull();
      expect(b.selectEvents()).toBe(2);
      b.drawing.undo();
      expect(b.drawing.selected).toBe(rect);

      b.drawing.clear();
      expect(b.drawing.selected).toBeNull();
      b.drawing.undo();
      expect(b.drawing.selected).toBe(rect);

      b.drawing.undo();
      expect(b.drawing.paths).toHaveLength(0);
      expect(b.drawing.selected).toBeNull();
      b.drawing.select(null);
      b.drawing.redo();
      expect(b.drawing.selected).toBeNull();
    });

    it("the select event also fires when the selected shape gets another Path2D, and selected is the one in paths", () => {
      const b = board();
      const rect = b.drawing.add(RECT, RECT_STYLE);
      const seen: (Path2D | null)[] = [];
      b.drawing.addEventListener("select", () => seen.push(b.drawing.selected));
      b.tap([200, 100]);
      const original = b.drawing.paths[0] as Path2D;
      expect(original).toBe(rect);
      b.drawing.update(original, { shape: "M100 80L350 80L350 250L100 250Z" });
      const edited = b.drawing.paths[0] as Path2D;
      b.drawing.undo();
      b.drawing.redo();
      expect(seen).toEqual([original, edited, original, edited]);
      expect(edited).not.toBe(original);
    });

    it("restyle and a move keep the Path2D, so they fire no select event", () => {
      const b = board();
      const rect = b.drawing.add(RECT, RECT_STYLE);
      b.tap([200, 175]);
      b.drag([200, 175], [260, 235]);
      b.drawing.update(rect, { style: { fillStyle: "#cc3333" } });
      expect(b.selectEvents()).toBe(1);
      expect(b.drawing.selected).toBe(rect);
    });

    it("the selection stays when the tool changes; what a tool shows is drawn only while it is the tool", () => {
      const b = board();
      const rect = b.drawing.add(RECT, RECT_STYLE);
      b.tap([200, 100]);
      expect(b.marked(MARK_A)).toBe(true);

      b.drawing.tool = asTool(recordTool().tool);
      expect(b.drawing.selected).toBe(rect);
      expect(b.marked(MARK_A)).toBe(false);

      b.drawing.tool = asTool(pickTool({ overlay: markWhenSelected(MARK_A) }));
      expect(b.drawing.selected).toBe(rect);
      expect(b.marked(MARK_A)).toBe(true);
      b.drag([200, 100], [250, 80]);
      expect(first(b.drawing).transform).toEqual([1, 0, 0, 1, 50, -20]);
    });

    it("a tool that picks selects the shape it picks, and nothing when it picks nothing", () => {
      const b = board();
      const rect = b.drawing.add(RECT, RECT_STYLE);
      const fromTool: (Path2D | null)[] = [];
      b.drawing.tool = asTool(pickTool({ onPick: (path) => fromTool.push(path as Path2D | null) }));
      b.tap([200, 100]);
      expect(b.drawing.selected).toBe(rect);
      b.tap([600, 500]);
      expect(b.drawing.selected).toBeNull();
      expect(fromTool).toEqual([rect, null]);
      expect(b.selectEvents()).toBe(2);
    });
  });

  describe("what is drawn over the selected shape", () => {
    it("the selection stays when the tool changes, and only the overlay of the tool that is the tool is drawn", () => {
      const b = board({ tool: asTool(pickTool({ overlay: markWhenSelected(MARK_A) })) });
      const rect = b.drawing.add(RECT, RECT_STYLE);
      b.tap([200, 100]);
      expect(b.marked(MARK_A)).toBe(true);
      expect(b.marked(MARK_B)).toBe(false);

      b.drawing.tool = asTool(pickTool({ overlay: markWhenSelected(MARK_B) }));
      expect(b.marked(MARK_A)).toBe(false);
      expect(b.marked(MARK_B)).toBe(true);

      b.drawing.tool = asTool(strokeTool());
      expect(b.drawing.selected).toBe(rect);
      expect(b.marked(MARK_A)).toBe(false);
      expect(b.marked(MARK_B)).toBe(false);

      b.drawing.tool = null;
      expect(b.marked(MARK_A)).toBe(false);
      expect(b.marked(MARK_B)).toBe(false);

      b.drawing.tool = asTool(pickTool({ overlay: markWhenSelected(MARK_A) }));
      expect(b.drawing.selected).toBe(rect);
      expect(b.marked(MARK_A)).toBe(true);
    });
  });

  describe("a drag that is cancelled", () => {
    it("writes nothing: cancel(), a change of tool, and pointercancel", () => {
      const cancels: ((b: ReturnType<typeof board>) => void)[] = [
        (b) => b.drawing.cancel(),
        (b) => {
          b.drawing.tool = asTool(eraseTool());
        },
        (b) => b.fire("pointercancel", [340, 60]),
      ];
      for (const cancel of cancels) {
        const b = board();
        b.drawing.add(RECT, RECT_STYLE);
        const before = JSON.stringify(b.drawing);
        b.tap([200, 100]);

        b.fire("pointerdown", [300, 100]);
        b.fire("pointermove", [340, 60]);
        expect(b.drawing.active).toBe(true);
        cancel(b);
        b.fire("pointerup", [340, 60]);
        expect(JSON.stringify(b.drawing)).toBe(before);

        b.drawing.tool = asTool(strokeTool());
        b.fire("pointerdown", [200, 100]);
        b.fire("pointermove", [260, 160]);
        expect(b.drawing.active).toBe(true);
        cancel(b);
        b.fire("pointerup", [260, 160]);
        expect(JSON.stringify(b.drawing)).toBe(before);
        expect(b.drawing.active).toBe(false);
        b.drawing.undo();
        expect(b.drawing.paths).toHaveLength(0);
      }
    });
  });

  describe("saved data of what is edited", () => {
    it("an edited drawing is saved in the same format and loads with the same shapes and the same picture", () => {
      const points = wave(200);
      const b = board({ data: sceneOf(strokeShape(points)) });
      b.drawing.add(RECT, RECT_STYLE);
      b.tap([points[40] as number, points[41] as number]);
      b.drag(
        [points[40] as number, points[41] as number],
        [(points[40] as number) + 20, (points[41] as number) + 30],
      );
      b.tap([200, 100]);
      b.drag([200, 100], [250, 80]);

      const text = JSON.stringify(b.drawing);
      expect((JSON.parse(text) as { schema: number }).schema).toBe(1);

      const again = board({ data: JSON.parse(text) as DrawingData });
      expect(again.drawing.paths).toHaveLength(b.drawing.paths.length);
      expect(again.drawing.toSVG()).toBe(b.drawing.toSVG());
      expect(JSON.stringify(again.drawing)).toBe(text);
    });

    it("a drawing saved before the tools of today loads, and its shapes can be moved and changed", () => {
      const b = board({ data: fixture as unknown as DrawingData });
      const count = b.drawing.paths.length;
      const penStroke = "ydUEu7Of9gZuc5hqZsoQU";
      const movedTriangle = "lXXLoX8INwKvBEyYtuc1F";
      expect(saved(b.drawing).shapes[penStroke]?.points).toEqual([
        100, 100, 100, 100, 140, 130, 200, 120, 260, 160,
      ]);

      b.tap([200, 120]);
      b.drag([140, 130], [160, 150]);
      const stroke = saved(b.drawing).shapes[penStroke] as SavedShape;
      expect(stroke.points).toEqual([100, 100, 100, 100, 140, 130, 200, 120, 260, 160]);
      expect(stroke.transform).toEqual([1, 0, 0, 1, 20, 20]);
      expect(stroke.pressures).toHaveLength(5);

      expect(saved(b.drawing).shapes[movedTriangle]?.transform).toEqual([1, 0, 0, 1, 60, 70]);
      b.tap([560, 370]);
      b.drag([560, 370], [540, 380]);
      const triangle = saved(b.drawing).shapes[movedTriangle] as SavedShape;
      expect(triangle.d).toBe("M450 300L550 300L500 380Z");
      expect(triangle.transform).toEqual([1, 0, 0, 1, 40, 80]);

      const path = b.drawing.paths[b.drawing.paths.length - 1] as Path2D;
      b.drawing.update(path, { style: { strokeStyle: "#c33" } });
      expect(b.drawing.paths).toHaveLength(count);
      const again = board({ data: JSON.parse(JSON.stringify(b.drawing)) as DrawingData });
      expect(JSON.stringify(again.drawing)).toBe(JSON.stringify(b.drawing));
    });
  });
});

describe("draw with a tool that picks: double clicks", () => {
  const LEFT = 20;
  const TOP = 30;
  const UNITS_PER_PIXEL = 2;

  const POLYGON = "M100 100L300 120L280 260L90 240Z";
  const corner: XY = [300, 120];
  const ON_THE_TOP_SIDE_OF_THE_POLYGON: XY = [200, 110];
  const LINE = { strokeStyle: "#111111", lineWidth: 4, lineCap: "round", lineJoin: "round" };

  type XY = readonly [number, number];

  function board(tool: FakeTool | null, shapes: Record<string, unknown> = {}) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = `position:fixed;left:${LEFT}px;top:${TOP}px;width:400px;aspect-ratio:800/600`;
    document.body.append(canvas);
    const drawing = draw(canvas, {
      data: {
        schema: 1,
        width: 800,
        height: 600,
        background: "#ffffff",
        shapes: {
          shape: { id: "shape", type: "path", z: "a1", d: POLYGON, style: LINE },
          ...shapes,
        },
      } as DrawingData,
      tool: tool ? asTool(tool) : null,
    });
    const changes: boolean[] = [];
    drawing.addEventListener("change", () => changes.push(drawing.active));
    cleanup.push(() => {
      drawing.destroy();
      canvas.remove();
    });
    const fire = (type: string, [x, y]: XY, time?: number): PointerEvent => {
      const event = new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerType: "mouse",
        pointerId: 1,
        isPrimary: true,
        button: 0,
        buttons: 1,
        clientX: LEFT + x / UNITS_PER_PIXEL,
        clientY: TOP + y / UNITS_PER_PIXEL,
      });
      if (time !== undefined) Object.defineProperty(event, "timeStamp", { value: time });
      canvas.dispatchEvent(event);
      return event;
    };
    return { canvas, drawing, fire, changes };
  }

  const saved = (drawing: Drawing) =>
    JSON.parse(JSON.stringify(drawing)) as {
      shapes: Record<string, { d?: string; transform?: number[] }>;
    };

  describe("what draw does with two presses in a row", () => {
    it("a press the tool takes is prevented, and the shape is written when the second press is released, not before", () => {
      const b = board(pickTool());
      b.fire("pointerdown", ON_THE_TOP_SIDE_OF_THE_POLYGON, 10_000);
      b.fire("pointerup", ON_THE_TOP_SIDE_OF_THE_POLYGON, 10_050);
      b.changes.length = 0;

      b.fire("pointerdown", corner, 20_000);
      b.fire("pointerup", corner, 20_050);
      const second = b.fire("pointerdown", corner, 20_100);
      expect(second.defaultPrevented).toBe(true);
      b.fire("pointermove", [340, 160], 20_150);
      expect(saved(b.drawing).shapes.shape?.transform).toBeUndefined();
      expect(b.changes).toEqual([]);

      b.fire("pointerup", [340, 160], 20_200);
      expect(saved(b.drawing).shapes.shape?.d).toBe(POLYGON);
      expect(saved(b.drawing).shapes.shape?.transform).toEqual([1, 0, 0, 1, 40, 40]);
      expect(b.changes.length).toBeGreaterThan(0);
      expect(b.changes).not.toContain(true);
      b.drawing.undo();
      expect(b.drawing.canUndo).toBe(false);
    });

    it("a press the tool does not take is not prevented", () => {
      const b = board(pickTool());
      const empty = b.fire("pointerdown", [600, 500], 20_000);
      expect(empty.defaultPrevented).toBe(false);
      b.fire("pointerup", [600, 500], 20_050);
      const on = b.fire("pointerdown", corner, 20_100);
      expect(on.defaultPrevented).toBe(true);
    });

    it("a second press that is cancelled changes nothing: cancel(), a change of tool, and pointercancel", () => {
      const cancels: ((b: ReturnType<typeof board>) => void)[] = [
        (b) => b.drawing.cancel(),
        (b) => {
          b.drawing.tool = asTool(pickTool());
        },
        (b) => b.fire("pointercancel", corner, 20_150),
      ];
      for (const cancel of cancels) {
        const b = board(pickTool());
        b.fire("pointerdown", ON_THE_TOP_SIDE_OF_THE_POLYGON, 10_000);
        b.fire("pointerup", ON_THE_TOP_SIDE_OF_THE_POLYGON, 10_050);
        b.fire("pointerdown", corner, 20_000);
        b.fire("pointerup", corner, 20_050);
        b.fire("pointerdown", corner, 20_100);
        b.fire("pointermove", [340, 160], 20_120);
        cancel(b);
        b.fire("pointerup", [340, 160], 20_200);
        expect(saved(b.drawing).shapes.shape?.d).toBe(POLYGON);
        expect(saved(b.drawing).shapes.shape?.transform).toBeUndefined();
        expect(b.drawing.canUndo).toBe(false);
      }
    });

    it("the time of the presses is the time of the events, as the browser gives it", async () => {
      const { tool, presses } = recordTool();
      const b = board(tool);
      const down = (at: XY): PointerEvent => {
        const event = b.fire("pointerdown", at);
        b.fire("pointerup", at);
        return event;
      };
      const firstEvent = down(corner);
      await new Promise((resolve) => setTimeout(resolve, 450));
      const secondEvent = down(corner);
      expect(presses).toHaveLength(2);
      expect(presses[0]?.first.event.timeStamp).toBe(firstEvent.timeStamp);
      expect(presses[1]?.first.event.timeStamp).toBe(secondEvent.timeStamp);
      expect(secondEvent.timeStamp - firstEvent.timeStamp).toBeGreaterThanOrEqual(400);

      b.fire("pointerdown", corner, 12_345);
      expect(presses[2]?.first.event.timeStamp).toBe(12_345);
    });
  });

  describe("a drawing with points added and removed", () => {
    it("is saved in the same format and loads back the same", () => {
      const points = Array.from({ length: 120 }, (_, i) => (i % 2 === 0 ? 60 + i * 5 : 300));
      const shapes = {
        shape: { id: "shape", type: "path", z: "a2", d: "M100 40l180 80l-190 -10z", style: LINE },
        open: {
          id: "open",
          type: "path",
          z: "a3",
          d: "M400 40l100 0l100 0l0 100",
          style: LINE,
          transform: [1, 0, 0, 1, 10, 20],
        },
        line: { id: "line", type: "stroke", z: "a1", points, style: LINE },
        pressed: {
          id: "pressed",
          type: "stroke",
          z: "a4",
          points: [10, 500, 50, 520, 90, 500],
          pressures: [0.25, 0.5, 0.75],
          style: LINE,
        },
      };
      const { drawing } = board(null, shapes);
      const json = JSON.parse(JSON.stringify(drawing));
      expect(json.shapes.shape.d).toBe("M100 40l180 80l-190 -10z");
      expect(json.shapes.open.d).toBe("M400 40l100 0l100 0l0 100");
      expect(json.shapes.open.transform).toEqual([1, 0, 0, 1, 10, 20]);
      expect(json.shapes.line.points).toHaveLength(points.length);
      expect(json.shapes.pressed.pressures).toEqual([0.25, 0.5, 0.75]);
      expect(Object.keys(json.shapes.line).sort()).toEqual(["id", "points", "style", "type", "z"]);

      const other = document.createElement("canvas");
      document.body.append(other);
      const loaded = draw(other, { data: json as DrawingData, tool: null });
      cleanup.push(() => {
        loaded.destroy();
        other.remove();
      });
      expect(JSON.parse(JSON.stringify(loaded))).toEqual(json);
      expect(loaded.toSVG()).toBe(drawing.toSVG());
      expect(loaded.paths).toHaveLength(4);
    });
  });
});

describe("draw gives a tool the size of a CSS pixel", () => {
  for (const shown of [800, 360]) {
    it(`unitsPerPixel is how many drawing units one CSS pixel covers: an 800 wide drawing shown ${shown} pixels wide`, () => {
      const canvas = document.createElement("canvas");
      canvas.style.cssText = `position:fixed;left:20px;top:30px;width:${shown}px;aspect-ratio:800/600`;
      document.body.append(canvas);
      const { tool, presses } = recordTool();
      const drawing = draw(canvas, { width: 800, height: 600, tool: asTool(tool) });
      cleanup.push(() => {
        drawing.destroy();
        canvas.remove();
      });
      fire(canvas, "pointerdown", 10, 10);
      expect(presses.map((p) => p.env.unitsPerPixel?.() ?? 0)).toEqual([800 / shown]);
    });
  }
});

describe("draw with a tool that draws a line", () => {
  it("the saved drawing loads back the same: toJSON, then data", () => {
    const canvas = page();
    const drawing = draw(canvas, {
      width: 800,
      height: 600,
      background: "#ffffff",
      tool: asTool(segmentTool({ strokeStyle: "#1d4ed8", lineWidth: 12 })),
    });
    cleanup.push(() => drawing.destroy());
    drag(canvas, [
      [100, 100],
      [500, 300],
    ]);
    drag(canvas, [
      [200, 400],
      [700, 420],
    ]);
    expect(drawing.paths).toHaveLength(2);
    const json = JSON.stringify(drawing);
    const other = document.createElement("canvas");
    document.body.append(other);
    const again = draw(other, { data: JSON.parse(json), tool: null });
    cleanup.push(() => {
      again.destroy();
      other.remove();
    });
    expect(JSON.stringify(again)).toBe(json);
    expect(again.toSVG()).toBe(drawing.toSVG());
  });
});

describe("drawing.paths, add, remove, pathAt and preview", () => {
  type Tool = NonNullable<Drawing["tool"]>;
  type Store = Parameters<typeof attachDrawingToStore>[1];
  const asTool = (tool: FakeTool): Tool => tool as unknown as Tool;

  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0)) f();
  });

  function setup(options: { width?: number } = {}) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;left:20px;top:30px;width:400px;aspect-ratio:800/600";
    document.body.append(canvas);
    const seen: boolean[] = [];
    let probeAt: [number, number] = [0, 0];
    const drawing = draw(canvas, {
      width: options.width ?? 800,
      height: 600,
      afterDraw(ctx) {
        const k = canvas.width / 800;
        const data = ctx.getImageData(
          Math.round(probeAt[0] * k) - 1,
          Math.round(probeAt[1] * k) - 1,
          3,
          3,
        ).data;
        seen.push(data.some((v, i) => i % 4 === 3 && v > 0));
      },
    });
    cleanup.push(() => {
      drawing.destroy();
      canvas.remove();
    });
    return {
      canvas,
      drawing,
      seen,
      probe(x: number, y: number) {
        probeAt = [x, y];
        drawing.redraw();
        return seen.at(-1);
      },
    };
  }

  function fire(canvas: HTMLCanvasElement, type: string, x: number, y: number): void {
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType: "mouse",
        button: 0,
        clientX: 20 + x / 2,
        clientY: 30 + y / 2,
      }),
    );
  }

  const flush = () => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

  function catches(fn: () => unknown): unknown {
    try {
      fn();
    } catch (error) {
      return error;
    }
    return undefined;
  }

  describe("drawing.paths, add, remove, pathAt", () => {
    it("add takes path data and returns the Path2D that is in paths", () => {
      const { drawing } = setup();
      const p = drawing.add("M10 10L90 10L50 80Z", { fillStyle: "#36c" });
      expect(p).toBeInstanceOf(Path2D);
      expect(drawing.paths.at(-1)).toBe(p);
      expect(drawing.pathAt(50, 30)).toBe(p);
      expect(drawing.pathAt(300, 300)).toBeUndefined();
      expect(drawing.remove(p)).toBe(true);
      expect(drawing.remove(p)).toBe(false);
      expect(drawing.paths).toEqual([]);
    });

    it("add takes a function that draws, and the new shape goes on top", () => {
      const { drawing } = setup();
      const triangle = drawing.add("M10 10L90 10L50 80Z", { fillStyle: "#36c" });
      const circle = drawing.add((path) => path.arc(50, 50, 20, 0, Math.PI * 2), {
        strokeStyle: "#c33",
      });
      expect(drawing.paths).toEqual([triangle, circle]);
      expect(drawing.pathAt(50, 30)).toBe(circle);
      expect(drawing.pathAt(15, 12)).toBe(triangle);
      expect(drawing.toSVG()).toContain("<path");
    });

    it("README: draws drawing.paths on another context", () => {
      const { drawing } = setup();
      drawing.add("M0 0L100 0L100 100L0 100Z", { fillStyle: "#000" });
      drawing.add("M200 50L300 50", { strokeStyle: "#000", lineWidth: 10 });
      const thumbnail = document.createElement("canvas");
      thumbnail.width = 400;
      thumbnail.height = 100;
      const ctx = thumbnail.getContext("2d") as CanvasRenderingContext2D;
      for (const path of drawing.paths) {
        ctx.fill(path);
        ctx.stroke(path);
      }
      const alpha = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3];
      expect(alpha(50, 50)).toBe(255);
      expect(alpha(250, 50)).toBeGreaterThan(0);
      expect(alpha(150, 50)).toBe(0);
    });

    it("README: pointOf, pathAt, remove on dblclick", () => {
      const { drawing, canvas } = setup();
      const p = drawing.add("M100 100L300 100L300 300L100 300Z", { fillStyle: "#36c" });
      canvas.addEventListener("dblclick", (event) => {
        const { x, y } = drawing.pointOf(event);
        const hit = drawing.pathAt(x, y);
        if (hit) drawing.remove(hit);
      });
      canvas.dispatchEvent(
        new MouseEvent("dblclick", { clientX: 20 + 100, clientY: 30 + 100, bubbles: true }),
      );
      expect(drawing.paths).toEqual([]);
      expect(drawing.pathAt(200, 200)).toBeUndefined();
      expect(drawing.remove(p)).toBe(false);
    });

    it("README: a circle tool written with the standard pointer events only", () => {
      const { drawing, canvas } = setup();
      canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
      drawing.tool = null;
      const style = { strokeStyle: "#111", lineWidth: 2 };
      let start: DOMPoint | null = null;
      const circleTo = (event: PointerEvent) => (path: CanvasPath) => {
        const { x, y } = drawing.pointOf(event);
        if (!start) return;
        path.arc(start.x, start.y, Math.hypot(x - start.x, y - start.y), 0, Math.PI * 2);
      };
      canvas.addEventListener("pointerdown", (event) => {
        start = drawing.pointOf(event);
        canvas.setPointerCapture(event.pointerId);
      });
      canvas.addEventListener("pointermove", (event) => {
        if (start) drawing.preview(circleTo(event), style);
      });
      canvas.addEventListener("pointerup", (event) => {
        if (!start) return;
        drawing.add(circleTo(event), style);
        start = null;
      });
      let changes = 0;
      drawing.addEventListener("change", () => changes++);

      fire(canvas, "pointerdown", 400, 300);
      fire(canvas, "pointermove", 450, 300);
      expect(drawing.paths).toEqual([]);
      expect(changes).toBe(0);
      fire(canvas, "pointermove", 500, 300);
      fire(canvas, "pointerup", 500, 300);
      expect(drawing.paths).toHaveLength(1);
      expect(changes).toBe(1);
      expect(drawing.pathAt(500, 300)).toBe(drawing.paths[0]);
      expect(drawing.canUndo).toBe(true);
      drawing.undo();
      expect(drawing.paths).toEqual([]);
    });

    it("add then undo removes it from paths, redo brings it back with the same Path2D, also after a redraw", async () => {
      const { drawing } = setup();
      const added = drawing.add("M10 10L90 10L50 80Z", { fillStyle: "#36c" });
      drawing.undo();
      expect(drawing.paths).toEqual([]);
      expect(drawing.pathAt(50, 30)).toBeUndefined();
      await flush();
      drawing.redo();
      expect(drawing.paths).toHaveLength(1);
      expect(drawing.paths[0]).toBe(added);
      expect(drawing.pathAt(50, 30)).toBe(added);
    });

    it("remove then undo brings the shape back with the same Path2D, also after a redraw", async () => {
      const { drawing } = setup();
      const p = drawing.add("M10 10L90 10L50 80Z", { fillStyle: "#36c" });
      drawing.remove(p);
      await flush();
      drawing.undo();
      expect(drawing.paths[0]).toBe(p);
      expect(drawing.remove(p)).toBe(true);
    });

    it("remove is one undo step", () => {
      const { drawing } = setup();
      const p = drawing.add("M10 10L90 10L50 80Z", { fillStyle: "#36c" });
      drawing.remove(p);
      drawing.undo();
      expect(drawing.paths).toHaveLength(1);
    });

    it("remove returns false for a Path2D that is not in the drawing", () => {
      const { drawing } = setup();
      const other = setup().drawing;
      const foreign = other.add("M0 0L10 10", { strokeStyle: "#000" });
      expect(drawing.remove(foreign)).toBe(false);
      expect(drawing.remove(new Path2D("M0 0L10 10"))).toBe(false);
      expect(other.paths).toEqual([foreign]);
    });

    it("paths is the same array object until the drawing changes", () => {
      const { drawing } = setup();
      expect(drawing.paths).toBe(drawing.paths);
      const empty = drawing.paths;
      const p = drawing.add("M10 10L90 10", { strokeStyle: "#000" });
      const one = drawing.paths;
      expect(one).not.toBe(empty);
      expect(drawing.paths).toBe(one);
      drawing.remove(p);
      expect(drawing.paths).not.toBe(one);
    });
  });

  describe("invalid input", () => {
    it("throws ValidationError (not SyntaxError) for unreadable path data, and writes nothing", () => {
      const { drawing } = setup();
      let changes = 0;
      drawing.addEventListener("change", () => changes++);
      const error = catches(() => drawing.add("M10"));
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(SyntaxError);
      expect(isValidationError(error)).toBe(true);
      expect(isValidationError(error) && error.issues[0]?.path).toBe("d");
      expect(isValidationError(catches(() => drawing.add("hello")))).toBe(true);
      expect(
        isValidationError(catches(() => drawing.add("M0 0L1 1", { strokeStyle: 5 } as never))),
      ).toBe(true);
      expect(isValidationError(catches(() => drawing.add("M0 0L1 1", { nope: 1 } as never)))).toBe(
        true,
      );
      expect(isValidationError(catches(() => drawing.preview("M10")))).toBe(true);
      expect(drawing.paths).toEqual([]);
      expect(drawing.canUndo).toBe(false);
      expect(changes).toBe(0);
    });
  });

  describe("what add and preview accept", () => {
    it("add returns the same object as the matching element of paths, for a string and for a function", () => {
      const { drawing } = setup();
      const fromString = drawing.add("M10 10L90 10", { strokeStyle: "#000" });
      const fromFunction = drawing.add(
        (path) => {
          path.moveTo(0, 0);
          path.lineTo(50, 50);
        },
        { strokeStyle: "#000" },
      );
      expect(drawing.paths[0]).toBe(fromString);
      expect(drawing.paths[1]).toBe(fromFunction);
    });

    it("throws a clear TypeError for a Path2D object, null, a number and undefined, and writes nothing", () => {
      const { drawing } = setup();
      let changes = 0;
      drawing.addEventListener("change", () => changes++);
      for (const bad of [new Path2D("M0 0L1 1"), null, 5, undefined]) {
        for (const method of ["add", "preview"] as const) {
          if (method === "preview" && bad === null) continue;
          const error = catches(() => drawing[method](bad as never));
          expect(error, `${method}(${String(bad)})`).toBeInstanceOf(TypeError);
          expect((error as TypeError).message).toBe(
            `drawing.${method}: pass SVG path data (a string) or a function that draws on a CanvasPath; a Path2D object cannot be passed in`,
          );
        }
      }
      expect(drawing.paths).toEqual([]);
      expect(drawing.canUndo).toBe(false);
      expect(changes).toBe(0);
    });

    it("preview(null) still works, also after preview refused a Path2D object", () => {
      const { drawing } = setup();
      drawing.preview("M0 100L800 100", { strokeStyle: "#000", lineWidth: 20 });
      expect(catches(() => drawing.preview(new Path2D() as never))).toBeInstanceOf(TypeError);
      expect(catches(() => drawing.preview(null))).toBeUndefined();
    });
  });

  describe("preview", () => {
    it("is shown, but is not in paths, the SVG, the undo history or a change event", async () => {
      const { drawing, probe } = setup();
      let changes = 0;
      drawing.addEventListener("change", () => changes++);
      drawing.preview("M0 100L800 100", { strokeStyle: "#000", lineWidth: 20 });
      await flush();
      expect(probe(400, 100)).toBe(true);
      expect(drawing.paths).toEqual([]);
      expect(drawing.toSVG()).not.toContain("<path");
      expect(drawing.canUndo).toBe(false);
      expect(changes).toBe(0);
    });

    it("is replaced by the next preview, and cleared by preview(null)", () => {
      const { drawing, probe } = setup();
      drawing.preview("M0 100L800 100", { strokeStyle: "#000", lineWidth: 20 });
      expect(probe(400, 100)).toBe(true);
      drawing.preview("M0 400L800 400", { strokeStyle: "#000", lineWidth: 20 });
      expect(probe(400, 100)).toBe(false);
      expect(probe(400, 400)).toBe(true);
      drawing.preview(null);
      expect(probe(400, 400)).toBe(false);
    });

    it("is cleared by add and by cancel()", () => {
      const { drawing, probe } = setup();
      drawing.preview("M0 100L800 100", { strokeStyle: "#000", lineWidth: 20 });
      drawing.add("M0 400L800 400", { strokeStyle: "#000", lineWidth: 20 });
      expect(probe(400, 100)).toBe(false);
      expect(probe(400, 400)).toBe(true);
      drawing.preview("M0 100L800 100", { strokeStyle: "#000", lineWidth: 20 });
      expect(probe(400, 100)).toBe(true);
      drawing.cancel();
      expect(probe(400, 100)).toBe(false);
    });
  });

  describe("handles", () => {
    it("a tool that moves a shape: its Path2D stays the same object, pathAt follows, and env.handleOf gives that Path2D", () => {
      const { drawing, canvas } = setup();
      const p = drawing.add("M100 100L200 100L200 200L100 200Z", { fillStyle: "#36c" });
      const selected: unknown[] = [];
      drawing.tool = asTool(pickTool({ onPick: (s) => selected.push(s) }));
      const before = drawing.paths;

      fire(canvas, "pointerdown", 150, 150);
      fire(canvas, "pointermove", 450, 350);
      fire(canvas, "pointerup", 450, 350);

      expect(selected).toEqual([p]);
      expect(selected[0]).toBe(p);
      expect(drawing.paths.at(-1)).toBe(p);
      expect(drawing.paths).toBe(before);
      expect(drawing.pathAt(450, 350)).toBe(p);
      expect(drawing.pathAt(150, 150)).toBeUndefined();
      fire(canvas, "pointerdown", 700, 500);
      expect(selected.at(-1)).toBeNull();
    });

    it("restyling keeps the Path2D; changing the geometry replaces it", () => {
      const store = fakeStore([], { width: 800, height: 600 });
      store.apply({
        op: "put",
        shape: { type: "path", id: "s1", z: "a1", d: "M0 0L10 10", style: { strokeStyle: "#000" } },
      });
      const canvas = document.createElement("canvas");
      canvas.style.cssText = "position:fixed;left:20px;top:30px;width:400px;aspect-ratio:800/600";
      document.body.append(canvas);
      const drawing: Drawing = attachDrawingToStore(canvas, store as unknown as Store);
      cleanup.push(() => {
        drawing.destroy();
        canvas.remove();
      });
      const first = drawing.paths[0];
      store.apply({ op: "update", id: "s1", props: { style: { strokeStyle: "#f00" } } });
      store.apply({ op: "update", id: "s1", props: { transform: [1, 0, 0, 1, 5, 5] } });
      store.apply({ op: "update", id: "s1", props: { z: "a2" } });
      expect(drawing.paths).toEqual([first]);
      expect(drawing.paths[0]).toBe(first);
      store.apply({ op: "update", id: "s1", props: { d: "M0 0L50 50" } });
      expect(drawing.paths).toHaveLength(1);
      expect(drawing.paths[0]).not.toBe(first);
      expect(drawing.remove(first as Path2D)).toBe(false);
      expect(drawing.remove(drawing.paths[0] as Path2D)).toBe(true);
    });

    it("a stroke that a tool is drawing joins paths when the drag ends", () => {
      const { drawing, canvas } = setup();
      drawing.tool = asTool(strokeTool({ strokeStyle: "#111", lineWidth: 4 }));
      const lengths: number[] = [];
      drawing.addEventListener("change", () => lengths.push(drawing.paths.length));

      fire(canvas, "pointerdown", 100, 100);
      fire(canvas, "pointermove", 200, 150);
      fire(canvas, "pointermove", 300, 100);
      expect(drawing.paths).toEqual([]);
      expect(drawing.pathAt(200, 150)).toBeUndefined();
      fire(canvas, "pointerup", 300, 100);
      expect(drawing.paths).toHaveLength(1);
      expect(lengths.at(-1)).toBe(1);
      expect(drawing.pathAt(200, 150)).toBe(drawing.paths[0]);
    });
  });
});

describe("drawing.clear and drawing.get", () => {
  type Tool = NonNullable<Drawing["tool"]>;
  const asTool = (tool: FakeTool): Tool => tool as unknown as Tool;

  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0)) f();
  });

  function setup(options: { background?: string } = {}) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;left:20px;top:30px;width:400px;aspect-ratio:800/600";
    document.body.append(canvas);
    canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
    let probeAt: [number, number] = [0, 0];
    let seen = false;
    const drawing = draw(canvas, {
      width: 800,
      height: 600,
      ...options,
      afterDraw(ctx) {
        const k = canvas.width / 800;
        const data = ctx.getImageData(
          Math.round(probeAt[0] * k) - 1,
          Math.round(probeAt[1] * k) - 1,
          3,
          3,
        ).data;
        seen = data.some((v, i) => i % 4 === 3 && v > 0);
      },
    });
    cleanup.push(() => {
      drawing.destroy();
      canvas.remove();
    });
    const changes: number[] = [];
    drawing.addEventListener("change", () => changes.push(drawing.paths.length));
    return {
      canvas,
      drawing,
      changes,
      painted(x: number, y: number) {
        probeAt = [x, y];
        drawing.redraw();
        return seen;
      },
    };
  }

  function fire(canvas: HTMLCanvasElement, type: string, x: number, y: number): void {
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType: "mouse",
        button: 0,
        clientX: 20 + x / 2,
        clientY: 30 + y / 2,
      }),
    );
  }

  function drag(canvas: HTMLCanvasElement, from: [number, number], to: [number, number]): void {
    fire(canvas, "pointerdown", ...from);
    fire(canvas, "pointermove", ...to);
    fire(canvas, "pointerup", ...to);
  }

  const frames = async () => {
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
  };

  function ownContext(): CanvasRenderingContext2D {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) throw new Error("cannot get a 2d context");
    return ctx;
  }

  const SQUARE = "M100 100L200 100L200 200L100 200Z";

  /** A `DOMMatrix` has no own properties, so `toEqual` on it compares nothing */
  const numbers = (m: DOMMatrix | undefined) => m && [m.a, m.b, m.c, m.d, m.e, m.f];
  const IDENTITY = [1, 0, 0, 1, 0, 0];

  describe("drawing.clear", () => {
    it("removes every shape as one undo step; undo brings back the same Path2D objects", async () => {
      const { drawing, canvas, changes } = setup();
      const a = drawing.add(SQUARE, { fillStyle: "#36c" });
      const b = drawing.add("M300 300L500 300", { strokeStyle: "#c33", lineWidth: 6 });
      const c = drawing.add((path) => path.arc(600, 150, 40, 0, Math.PI * 2), {
        fillStyle: "#111",
      });
      drawing.tool = asTool(pickTool());
      drag(canvas, [150, 150], [250, 350]);
      drawing.tool = null;
      const before = [...drawing.paths];
      expect(before).toEqual([a, b, c]);
      expect(numbers(drawing.get(a)?.transform)).toEqual([1, 0, 0, 1, 100, 200]);
      await frames();
      changes.length = 0;

      drawing.clear();
      expect(drawing.paths).toEqual([]);
      expect(changes).toEqual([0]);
      expect(drawing.canUndo).toBe(true);
      expect(drawing.toSVG()).not.toContain("<path");
      await frames();

      drawing.undo();
      expect(drawing.paths).toHaveLength(3);
      for (const [i, path] of before.entries()) expect(drawing.paths[i]).toBe(path);
      expect(numbers(drawing.get(a)?.transform)).toEqual([1, 0, 0, 1, 100, 200]);
      expect(drawing.get(b)?.style).toEqual({ strokeStyle: "#c33", lineWidth: 6 });
      expect(drawing.pathAt(250, 350)).toBe(a);

      drawing.redo();
      expect(drawing.paths).toEqual([]);
      drawing.undo();
      drawing.undo();
      expect(numbers(drawing.get(a)?.transform)).toEqual(IDENTITY);
      expect(drawing.paths[0]).toBe(a);
    });

    it("a shape that undo brings back is known again at once, also when a redraw came in between", async () => {
      const { drawing } = setup();
      const a = drawing.add(SQUARE, { fillStyle: "#36c" });
      drawing.clear();
      await frames();
      expect(drawing.get(a)?.style).toBeUndefined();
      expect(drawing.remove(a)).toBe(false);

      drawing.undo();
      expect(drawing.get(a)?.style).toEqual({ fillStyle: "#36c" });
      expect(numbers(drawing.get(a)?.transform)).toEqual(IDENTITY);
      expect(drawing.remove(a)).toBe(true);
      expect(drawing.paths).toEqual([]);
    });

    it("does nothing on an empty drawing: no undo step, no change event", () => {
      const { drawing, changes } = setup();
      drawing.clear();
      expect(changes).toEqual([]);
      expect(drawing.canUndo).toBe(false);

      drawing.add(SQUARE, { fillStyle: "#36c" });
      drawing.clear();
      changes.length = 0;
      drawing.clear();
      expect(changes).toEqual([]);
      drawing.undo();
      expect(drawing.paths).toHaveLength(1);
    });

    it("cancels a drag in progress first, so the stroke being drawn does not come back with undo", () => {
      const { drawing, canvas } = setup();
      const kept = drawing.add(SQUARE, { fillStyle: "#36c" });
      drawing.tool = asTool(strokeTool());
      fire(canvas, "pointerdown", 400, 400);
      fire(canvas, "pointermove", 500, 450);
      expect(drawing.active).toBe(true);

      drawing.clear();
      expect(drawing.active).toBe(false);
      expect(drawing.paths).toEqual([]);
      fire(canvas, "pointermove", 600, 400);
      fire(canvas, "pointerup", 600, 400);
      expect(drawing.paths).toEqual([]);

      drawing.undo();
      expect(drawing.paths).toEqual([kept]);
      expect(drawing.canUndo).toBe(true);
      drawing.undo();
      expect(drawing.paths).toEqual([]);
      expect(drawing.canUndo).toBe(false);
    });

    it("clears the preview, and keeps the size and the background", () => {
      const { drawing, painted } = setup({ background: "#ffe" });
      drawing.add(SQUARE, { fillStyle: "#36c" });
      drawing.preview("M400 400L600 400", { strokeStyle: "#111", lineWidth: 8 });
      expect(drawing.toSVG()).toContain("<path");

      drawing.clear();
      expect([drawing.width, drawing.height]).toEqual([800, 600]);
      const svg = drawing.toSVG();
      expect(svg).toContain("#ffe");
      expect(svg).not.toContain("<path");
      expect(painted(500, 400)).toBe(true);

      const bare = setup();
      bare.drawing.add(SQUARE, { fillStyle: "#36c" });
      bare.drawing.preview("M400 400L600 400", { strokeStyle: "#111", lineWidth: 8 });
      expect(bare.painted(500, 400)).toBe(true);
      bare.drawing.clear();
      expect(bare.painted(500, 400)).toBe(false);
      expect(bare.painted(150, 150)).toBe(false);
    });
  });

  describe("drawing.get().transform and drawing.get().style", () => {
    it("a moved shape keeps its Path2D; with get().transform applied it is hit at the new place, not the old", () => {
      const { drawing, canvas } = setup();
      const square = drawing.add(SQUARE, { fillStyle: "#36c" });
      const ctx = ownContext();
      expect(drawing.get(square)?.transform).toBeInstanceOf(DOMMatrix);
      expect(numbers(drawing.get(square)?.transform)).toEqual(IDENTITY);

      drawing.tool = asTool(pickTool());
      drag(canvas, [150, 150], [450, 350]);
      expect(drawing.paths).toEqual([square]);

      expect(ctx.isPointInPath(square, 150, 150)).toBe(true);
      expect(ctx.isPointInPath(square, 450, 350)).toBe(false);

      const m = drawing.get(square)?.transform as DOMMatrix;
      expect(numbers(m)).toEqual([1, 0, 0, 1, 300, 200]);
      ctx.setTransform(m);
      expect(ctx.isPointInPath(square, 450, 350)).toBe(true);
      expect(ctx.isPointInPath(square, 150, 150)).toBe(false);

      const moved = new Path2D();
      moved.addPath(square, m);
      ctx.resetTransform();
      expect(ctx.isPointInPath(moved, 450, 350)).toBe(true);
      expect(ctx.isPointInPath(moved, 150, 150)).toBe(false);

      drawing.undo();
      expect(numbers(drawing.get(square)?.transform)).toEqual(IDENTITY);
    });

    it("get().transform follows a drag of a tool that moves a shape before the release", () => {
      const { drawing, canvas } = setup();
      const square = drawing.add(SQUARE, { fillStyle: "#36c" });
      drawing.tool = asTool(pickTool());
      fire(canvas, "pointerdown", 150, 150);
      fire(canvas, "pointermove", 180, 190);
      expect(numbers(drawing.get(square)?.transform)).toEqual([1, 0, 0, 1, 30, 40]);
      fire(canvas, "pointermove", 250, 150);
      expect(numbers(drawing.get(square)?.transform)).toEqual([1, 0, 0, 1, 100, 0]);
      expect(drawing.paths).toEqual([square]);
      drawing.cancel();
      expect(numbers(drawing.get(square)?.transform)).toEqual(IDENTITY);
    });

    it("get().style returns the style a shape was added with, and the style a tool gave it", () => {
      const { drawing, canvas } = setup();
      const style: PathStyle = {
        strokeStyle: "#111",
        lineWidth: 4,
        lineCap: "round",
        lineDash: [8, 8],
        globalAlpha: 0.5,
      };
      const line = drawing.add("M100 100L300 100", style);
      expect(drawing.get(line)?.style).toEqual(style);
      expect(drawing.get(drawing.add("M0 0L10 10"))?.style).toEqual({});

      drawing.tool = asTool(strokeTool({ strokeStyle: "#c33", lineWidth: 6 }));
      drag(canvas, [400, 400], [500, 450]);
      expect(drawing.get(drawing.paths.at(-1) as Path2D)?.style).toEqual({
        strokeStyle: "#c33",
        lineWidth: 6,
        lineCap: "round",
        lineJoin: "round",
      });
    });

    it("both return copies: changing them does not change the drawing", () => {
      const { drawing } = setup();
      const line = drawing.add("M100 100L300 100", {
        strokeStyle: "#111",
        lineWidth: 4,
        lineDash: [8, 8],
      });
      const style = drawing.get(line)?.style as PathStyle;
      style.strokeStyle = "#f00";
      (style.lineDash as number[] | undefined)?.push(99);
      expect(drawing.get(line)?.style).toEqual({
        strokeStyle: "#111",
        lineWidth: 4,
        lineDash: [8, 8],
      });
      expect(drawing.get(line)?.style).not.toBe(drawing.get(line)?.style);

      const m = drawing.get(line)?.transform as DOMMatrix;
      m.translateSelf(50, 50);
      expect(numbers(drawing.get(line)?.transform)).toEqual(IDENTITY);
      expect(drawing.pathAt(200, 100)).toBe(line);
      expect(drawing.canUndo).toBe(true);
      drawing.undo();
      expect(drawing.canUndo).toBe(false);
    });

    it("both are undefined for a Path2D that is not in the drawing", () => {
      const { drawing } = setup();
      const other = setup().drawing;
      const foreign = other.add(SQUARE, { fillStyle: "#36c" });
      const removed = drawing.add(SQUARE, { fillStyle: "#36c" });
      drawing.remove(removed);
      for (const path of [foreign, removed, new Path2D(SQUARE)]) {
        expect(drawing.get(path)?.transform).toBeUndefined();
        expect(drawing.get(path)?.style).toBeUndefined();
      }
      drawing.undo();
      expect(drawing.get(removed)?.style).toEqual({ fillStyle: "#36c" });
    });
  });

  describe("tools without options", () => {
    it("a tool made without options gets the color #000 and the width 2 from draw, and the hit tester with the radius it asks", () => {
      const { drawing, canvas } = setup();
      drawing.tool = asTool(strokeTool());
      drag(canvas, [100, 100], [300, 100]);
      expect(drawing.get(drawing.paths[0] as Path2D)?.style).toMatchObject({
        strokeStyle: "#000",
        lineWidth: 2,
      });

      drawing.tool = asTool(boxTool());
      drag(canvas, [400, 300], [600, 500]);
      expect(drawing.get(drawing.paths[1] as Path2D)?.style).toMatchObject({
        strokeStyle: "#000",
        lineWidth: 2,
      });
      expect(drawing.paths).toHaveLength(2);

      const lineY = 100;
      const halfLineWidth = 1;
      const defaultRadius = 8;
      const justOutOfReach = lineY + halfLineWidth + defaultRadius + 3;
      const justInReach = lineY + halfLineWidth + defaultRadius - 1;
      drawing.tool = asTool(eraseTool());
      drag(canvas, [200, justOutOfReach], [200, justOutOfReach]);
      expect(drawing.paths).toHaveLength(2);
      drag(canvas, [200, justInReach], [200, justInReach]);
      expect(drawing.paths).toHaveLength(1);
    });

    it("a part of the options can be passed", () => {
      const { drawing, canvas } = setup();
      drawing.tool = asTool(strokeTool({ lineWidth: 6 }));
      drag(canvas, [100, 100], [300, 100]);
      expect(drawing.get(drawing.paths[0] as Path2D)?.style).toMatchObject({
        strokeStyle: "#000",
        lineWidth: 6,
      });
    });
  });

  describe("the error of add and preview for bad data", () => {
    it("is a ValidationError with its issues, for what add and preview throw", () => {
      const { drawing } = setup();
      let seen: readonly { path?: string }[] = [];
      try {
        drawing.add("M 0 0 L x");
      } catch (error) {
        if (!isValidationError(error)) throw error;
        seen = error.issues;
        expect(error.name).toBe("ValidationError");
      }
      expect(seen[0]?.path).toBe("d");

      seen = [];
      try {
        drawing.preview("M0 0L10 10", { lineWidth: -1 });
      } catch (error) {
        if (!isValidationError(error)) throw error;
        seen = error.issues;
      }
      expect(seen.length).toBeGreaterThan(0);
      expect(drawing.paths).toEqual([]);
    });

    it("is not a ValidationError for the TypeError of a wrong argument", () => {
      const { drawing } = setup();
      let caught: unknown;
      try {
        drawing.add(new Path2D() as unknown as string);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(TypeError);
      expect((caught as Error).name).not.toBe("ValidationError");
      expect(caught).not.toHaveProperty("issues");
    });
  });
});

describe("drawing.update", () => {
  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0)) f();
  });

  const SQUARE = "M100 100L300 100L300 300L100 300Z";
  const TRIANGLE = "M100 100L300 100L200 300Z";

  function setup() {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;left:20px;top:30px;width:400px;aspect-ratio:800/600";
    document.body.append(canvas);
    const drawing = draw(canvas, { width: 800, height: 600 });
    cleanup.push(() => {
      drawing.destroy();
      canvas.remove();
    });
    let changes = 0;
    drawing.addEventListener("change", () => changes++);
    const square = drawing.add(SQUARE, { strokeStyle: "#111", lineWidth: 4 });
    const undoSteps = () => {
      let steps = 0;
      while (drawing.canUndo) {
        drawing.undo();
        steps++;
      }
      for (let i = 0; i < steps; i++) drawing.redo();
      return steps;
    };
    return { drawing, square, changes: () => changes, undoSteps };
  }

  describe("drawing.get", () => {
    it("gives the path data, the style, the transform and the flags of a shape in one object", () => {
      const { drawing, square } = setup();
      const shape = drawing.get(square);
      expect(shape).toEqual({
        d: SQUARE,
        style: { strokeStyle: "#111", lineWidth: 4 },
        transform: new DOMMatrix(),
        bounds: new DOMRectReadOnly(100, 100, 200, 200),
        hidden: false,
        locked: false,
      });
      expect(shape?.transform).toBeInstanceOf(DOMMatrix);
    });

    describe("bounds", () => {
      const box = (path: Path2D, drawing: ReturnType<typeof setup>["drawing"]) => {
        const rect = drawing.get(path)?.bounds;
        return rect && [rect.x, rect.y, rect.width, rect.height];
      };

      it("is the box of the curve as drawn: moved and scaled with the transform", () => {
        const { drawing, square } = setup();
        expect(drawing.get(square)?.bounds).toBeInstanceOf(DOMRectReadOnly);
        expect(box(square, drawing)).toEqual([100, 100, 200, 200]);
        drawing.update(square, { transform: { a: 2, d: 2, e: 10, f: -20 } });
        expect(box(square, drawing)).toEqual([210, 180, 400, 400]);
      });

      it("follows the curve, not the control points, and leaves out the width of the line", () => {
        const { drawing } = setup();
        const curve = drawing.add("M0 0C0 100 100 100 100 0", {
          strokeStyle: "#111",
          lineWidth: 40,
        });
        const arc = drawing.add("M0 50A50 50 0 0 1 100 50", { strokeStyle: "#111", lineWidth: 40 });
        expect(box(curve, drawing)).toEqual([0, 0, 100, 75]);
        expect(box(arc, drawing)?.map((n) => Math.round(n * 100) / 100)).toEqual([0, 0, 100, 50]);
      });

      it("is a box without a width for a vertical line, and without a height for a horizontal line", () => {
        const { drawing } = setup();
        expect(box(drawing.add("M10 20L10 80", { strokeStyle: "#111" }), drawing)).toEqual([
          10, 20, 0, 60,
        ]);
        expect(box(drawing.add("M10 20L90 20", { strokeStyle: "#111" }), drawing)).toEqual([
          10, 20, 80, 0,
        ]);
      });

      it("is null for a shape that draws nothing", () => {
        const { drawing } = setup();
        const empty = drawing.add("M10 10", { strokeStyle: "#111" });
        expect(drawing.get(empty)?.bounds).toBeNull();
      });

      it("is there for a pen stroke, along its points", () => {
        const canvas = document.createElement("canvas");
        document.body.append(canvas);
        const drawing = draw(canvas, {
          width: 800,
          height: 600,
          data: {
            schema: 1,
            width: 800,
            height: 600,
            shapes: {
              pen: {
                id: "pen",
                type: "stroke",
                z: "a1",
                points: [10, 10, 50, 40, 90, 10],
                style: { strokeStyle: "#c33", lineWidth: 5 },
              },
            },
          } as never,
        });
        cleanup.push(() => {
          drawing.destroy();
          canvas.remove();
        });
        const [pen] = drawing.paths as [Path2D];
        const bounds = drawing.get(pen)?.bounds;
        expect(bounds?.x).toBeCloseTo(10, 0);
        expect(bounds?.y).toBeCloseTo(10, 0);
        expect(bounds?.width).toBeCloseTo(80, 0);
        expect(bounds?.height).toBeGreaterThan(10);
        expect(bounds?.height).toBeLessThan(40);
      });

      it("is a copy: changing it does not change the shape", () => {
        const { drawing, square } = setup();
        expect(drawing.get(square)?.bounds).not.toBe(drawing.get(square)?.bounds);
      });
    });

    it("gives copies: changing what it returned does not change the shape", () => {
      const { drawing, square } = setup();
      const first = drawing.get(square);
      if (!first) throw new Error("the square is in the drawing");
      first.style.strokeStyle = "#f00";
      first.transform.translateSelf(50, 0);
      Object.assign(first, { hidden: true });
      expect(drawing.get(square)).toMatchObject({
        style: { strokeStyle: "#111", lineWidth: 4 },
        hidden: false,
      });
      expect(drawing.get(square)?.transform.e).toBe(0);
      expect(drawing.get(square)).not.toBe(drawing.get(square));
    });

    it("is undefined for a Path2D that is not in the drawing", () => {
      const { drawing, square } = setup();
      expect(drawing.get(new Path2D(SQUARE))).toBeUndefined();
      drawing.remove(square);
      expect(drawing.get(square)).toBeUndefined();
    });
  });

  describe("drawing.update", () => {
    it("changes the style, the place and the flags in one call, as one undo step and one change event", () => {
      const { drawing, square, changes, undoSteps } = setup();
      const before = changes();

      const result = drawing.update(square, {
        style: { strokeStyle: "#e03131" },
        transform: { a: 2, d: 2, e: 10, f: 20 },
        locked: true,
      });

      expect(result).toBe(square);
      expect(drawing.get(square)).toMatchObject({
        style: { strokeStyle: "#e03131", lineWidth: 4 },
        hidden: false,
        locked: true,
      });
      const m = drawing.get(square)?.transform;
      expect([m?.a, m?.d, m?.e, m?.f]).toEqual([2, 2, 10, 20]);
      expect(changes() - before).toBe(1);
      expect(undoSteps()).toBe(2);

      drawing.undo();
      expect(drawing.get(square)).toMatchObject({
        style: { strokeStyle: "#111", lineWidth: 4 },
        locked: false,
      });
      expect(drawing.get(square)?.transform.isIdentity).toBe(true);
    });

    it("gives new geometry a new Path2D, and the style and the transform of the same call apply to it", () => {
      const { drawing, square, changes, undoSteps } = setup();
      drawing.update(square, { transform: { a: 2, d: 2, e: 0, f: 0 }, hidden: true });
      const before = changes();

      const next = drawing.update(square, {
        shape: TRIANGLE,
        style: { fillStyle: "#36c" },
        transform: { a: 1, d: 1, e: 5, f: 0 },
      });

      expect(next).toBeInstanceOf(Path2D);
      expect(next).not.toBe(square);
      expect(drawing.paths).toEqual([next]);
      expect(drawing.get(square)).toBeUndefined();
      const shape = drawing.get(next as Path2D);
      expect(shape).toMatchObject({
        style: { strokeStyle: "#111", lineWidth: 8, fillStyle: "#36c" },
        hidden: true,
        locked: false,
      });
      expect([shape?.transform.a, shape?.transform.e]).toEqual([1, 5]);
      expect(shape?.d).toBe("M105 100L305 100L205 300Z");
      expect(changes() - before).toBe(1);
      expect(undoSteps()).toBe(3);

      drawing.undo();
      expect(drawing.paths).toEqual([square]);
    });

    it("does nothing for what the shape already has: no undo step, no change event, the same Path2D", () => {
      const { drawing, square, changes, undoSteps } = setup();
      const before = changes();
      expect(
        drawing.update(square, {
          shape: SQUARE,
          style: { strokeStyle: "#111" },
          transform: new DOMMatrix(),
          hidden: false,
          locked: false,
        }),
      ).toBe(square);
      expect(drawing.update(square, {})).toBe(square);
      expect(changes()).toBe(before);
      expect(undoSteps()).toBe(1);
    });

    it("writes nothing when one of the changes is wrong, also not the ones that are right", () => {
      const { drawing, square, changes } = setup();
      const before = changes();
      const wrong = [
        () => drawing.update(square, { locked: true, style: { lineWidth: -1 } }),
        () => drawing.update(square, { locked: true, shape: "M0 0 X" }),
        () => drawing.update(square, { locked: true, transform: { a: 2, d: 3 } }),
        () => drawing.update(square, { locked: true, shape: 5 as unknown as string }),
      ];
      const errors = wrong.map((call) => {
        try {
          call();
        } catch (error) {
          return error;
        }
        return undefined;
      });
      expect(errors.map((e) => isValidationError(e))).toEqual([true, true, false, false]);
      expect(errors[2]).toBeInstanceOf(RangeError);
      expect((errors[2] as Error).message).toContain("drawing.update:");
      expect(errors[3]).toBeInstanceOf(TypeError);
      expect((errors[3] as Error).message).toContain("drawing.update:");
      expect(drawing.get(square)).toMatchObject({ locked: false, style: { lineWidth: 4 } });
      expect(changes()).toBe(before);
    });

    it("is undefined, with nothing written, for a Path2D that is not in the drawing", () => {
      const { drawing, changes } = setup();
      const before = changes();
      expect(drawing.update(new Path2D(SQUARE), { hidden: true, shape: TRIANGLE })).toBeUndefined();
      expect(changes()).toBe(before);
    });
  });
});

describe("drawing.update({ shape })", () => {
  type Tool = NonNullable<Drawing["tool"]>;
  const asTool = (tool: FakeTool): Tool => tool as unknown as Tool;

  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0)) f();
  });

  function page(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;left:20px;top:30px;width:400px;aspect-ratio:800/600";
    document.body.append(canvas);
    canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
    cleanup.push(() => canvas.remove());
    return canvas;
  }

  function setup() {
    const canvas = page();
    const drawing = draw(canvas, { width: 800, height: 600 });
    cleanup.push(() => drawing.destroy());
    const changes: number[] = [];
    const selects: (Path2D | null)[] = [];
    drawing.addEventListener("change", () => changes.push(drawing.paths.length));
    drawing.addEventListener("select", () => selects.push(drawing.selected));
    return { canvas, drawing, changes, selects };
  }

  function setupWith(...shapes: Shape[]) {
    const canvas = page();
    const store = fakeStore(shapes, { width: 800, height: 600 });
    const drawing = attachDrawingToStore(canvas, store as never);
    cleanup.push(() => drawing.destroy());
    return { drawing, store };
  }

  function fire(canvas: HTMLCanvasElement, type: string, x: number, y: number): void {
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType: "mouse",
        button: 0,
        clientX: 20 + x / 2,
        clientY: 30 + y / 2,
      }),
    );
  }

  function drag(canvas: HTMLCanvasElement, from: [number, number], to: [number, number]): void {
    fire(canvas, "pointerdown", ...from);
    fire(canvas, "pointermove", ...to);
    fire(canvas, "pointerup", ...to);
  }

  function catches(fn: () => unknown): unknown {
    try {
      fn();
    } catch (error) {
      return error;
    }
    return undefined;
  }

  const SQUARE = "M100 100L300 100L300 300L100 300Z";

  describe("drawing.get().d", () => {
    it("gives the path data of an unmoved shape in absolute commands with at most 2 decimals", () => {
      const { drawing } = setup();
      const line = drawing.add("m10 20 l 30.12345 40");
      expect(drawing.get(line)?.d).toBe("M10 20L40.12 60");
    });

    it("gives the numbers where the shape is now, after a move", () => {
      const { drawing, canvas } = setup();
      const square = drawing.add(SQUARE, { fillStyle: "#36c" });
      drawing.tool = asTool(pickTool());
      drag(canvas, [200, 200], [300, 250]);
      expect(drawing.get(square)?.transform.e).toBe(100);
      expect(drawing.get(square)?.transform.f).toBe(50);
      expect(drawing.get(square)?.d).toBe("M200 150L400 150L400 350L200 350Z");
    });

    it("gives the numbers where a resized shape is", () => {
      const { drawing } = setupWith({
        type: "path",
        id: "s1",
        z: "a1",
        d: "M10 10L20 10L20 30Z",
        style: { fillStyle: "#36c" },
        transform: [2, 0, 0, 2, 5, 7],
      });
      const [path] = drawing.paths;
      expect(drawing.get(path as Path2D)?.d).toBe("M25 27L45 27L45 67Z");
    });

    it("gives the curve of a pen stroke", () => {
      const { drawing } = setupWith({
        type: "stroke",
        id: "s1",
        z: "a1",
        points: [10, 10, 50, 40, 90, 10],
        style: { strokeStyle: "#000" },
      });
      const d = drawing.get(drawing.paths[0] as Path2D)?.d;
      expect(d).toMatch(/^M10 10C/);
      expect(d).toMatch(/90 10$/);
      for (const number of d?.match(/-?\d+(\.\d+)?/g) ?? []) {
        expect(number.split(".")[1]?.length ?? 0).toBeLessThanOrEqual(2);
      }
    });

    it("is undefined for a Path2D that is not in the drawing", () => {
      const { drawing } = setup();
      const square = drawing.add(SQUARE);
      expect(drawing.get(new Path2D(SQUARE))?.d).toBeUndefined();
      drawing.remove(square);
      expect(drawing.get(square)?.d).toBeUndefined();
    });
  });

  describe("drawing.update({ shape })", () => {
    it("is one undo step, and undo gives back the old Path2D", () => {
      const { drawing } = setup();
      const square = drawing.add(SQUARE, { fillStyle: "#36c" });
      const steps = (): number => {
        let n = 0;
        while (drawing.canUndo) {
          drawing.undo();
          n++;
        }
        return n;
      };
      const next = drawing.update(square, { shape: "M10 10L200 40" });
      expect(next).toBeInstanceOf(Path2D);
      expect(next).not.toBe(square);
      expect(drawing.paths).toEqual([next]);
      expect(drawing.get(next as Path2D)?.d).toBe("M10 10L200 40");

      drawing.undo();
      expect(drawing.paths[0]).toBe(square);
      expect(drawing.get(square)?.d).toBe("M100 100L300 100L300 300L100 300Z");
      drawing.redo();
      expect(drawing.get(drawing.paths[0] as Path2D)?.d).toBe("M10 10L200 40");
      expect(steps()).toBe(2);
    });

    it("keeps the place in paths, the style and the flags", () => {
      const { drawing } = setup();
      const bottom = drawing.add("M0 0L10 10", { strokeStyle: "#111" });
      const middle = drawing.add(SQUARE, {
        fillStyle: "#36c",
        strokeStyle: "#c33",
        lineWidth: 4,
        lineDash: [5, 2],
      });
      const top = drawing.add("M50 50L60 60", { strokeStyle: "#222" });
      drawing.update(middle, { locked: true });
      const style = drawing.get(middle)?.style;

      const next = drawing.update(middle, { shape: "M10 10L200 40" }) as Path2D;
      expect(drawing.paths).toEqual([bottom, next, top]);
      expect(drawing.get(next)?.style).toEqual(style);
      expect(drawing.get(next)).toMatchObject({ hidden: false, locked: true });

      drawing.update(next, { locked: false, hidden: true });
      const again = drawing.update(next, { shape: "M0 0L5 5" }) as Path2D;
      expect(drawing.get(again)).toMatchObject({ hidden: true, locked: false });
      expect(drawing.paths).toEqual([bottom, again, top]);
    });

    it("takes a function that draws, as add does", () => {
      const { drawing } = setup();
      const square = drawing.add(SQUARE);
      const next = drawing.update(square, {
        shape: (p) => {
          p.moveTo(1, 2);
          p.lineTo(3, 4);
        },
      }) as Path2D;
      expect(drawing.get(next)?.d).toBe("M1 2L3 4");
    });

    it("clears the move: the shape is where it was drawn, and the new numbers say where it is", () => {
      const { drawing, canvas } = setup();
      const square = drawing.add(SQUARE, { fillStyle: "#36c" });
      drawing.tool = asTool(pickTool());
      drag(canvas, [200, 200], [300, 250]);
      const next = drawing.update(square, { shape: "M0 0L50 0L50 50Z" }) as Path2D;
      expect(drawing.get(next)?.transform.isIdentity).toBe(true);
      expect(drawing.get(next)?.d).toBe("M0 0L50 0L50 50Z");
    });

    it("keeps the look of a resized shape: the scale goes into lineWidth and lineDash", () => {
      const { drawing } = setupWith({
        type: "path",
        id: "s1",
        z: "a1",
        d: "M10 10L20 10L20 30Z",
        style: { strokeStyle: "#c33", lineWidth: 3, lineDash: [4, 2], lineDashOffset: 1 },
        transform: [2, 0, 0, 2, 5, 7],
      });
      const next = drawing.update(drawing.paths[0] as Path2D, {
        shape: "M25 27L45 27L45 68Z",
      }) as Path2D;
      expect(drawing.get(next)?.style).toEqual({
        strokeStyle: "#c33",
        lineWidth: 6,
        lineDash: [8, 4],
        lineDashOffset: 2,
      });
      expect(drawing.get(next)?.transform.isIdentity).toBe(true);
    });

    it("uses the default width 1 for a resized shape that has a strokeStyle but no lineWidth", () => {
      const { drawing } = setupWith({
        type: "path",
        id: "s1",
        z: "a1",
        d: "M0 0L10 10",
        style: { strokeStyle: "#000" },
        transform: [3, 0, 0, 3, 0, 0],
      });
      const next = drawing.update(drawing.paths[0] as Path2D, { shape: "M0 0L30 31" }) as Path2D;
      expect(drawing.get(next)?.style).toEqual({ strokeStyle: "#000", lineWidth: 3 });
    });

    it("does not add a lineWidth to a shape that is only filled", () => {
      const { drawing } = setupWith({
        type: "path",
        id: "s1",
        z: "a1",
        d: "M0 0L10 0L10 10Z",
        style: { fillStyle: "#000" },
        transform: [3, 0, 0, 3, 0, 0],
      });
      const next = drawing.update(drawing.paths[0] as Path2D, {
        shape: "M0 0L30 0L30 31Z",
      }) as Path2D;
      expect(drawing.get(next)?.style).toEqual({ fillStyle: "#000" });
    });

    it("makes a pen stroke a path: the pressure is gone, the style stays", () => {
      const { drawing, store } = setupWith({
        type: "stroke",
        id: "s1",
        z: "a1",
        points: [10, 10, 50, 40, 90, 10],
        pressures: [0.2, 0.9, 0.4],
        style: { strokeStyle: "#c33", lineWidth: 5, lineCap: "round" },
      });
      const stroke = drawing.paths[0] as Path2D;
      const next = drawing.update(stroke, { shape: "M10 10L90 10" }) as Path2D;
      const [shape] = Object.values(store.getScene().shapes);
      expect(shape).toMatchObject({
        type: "path",
        d: "M10 10L90 10",
        style: { strokeStyle: "#c33", lineWidth: 5, lineCap: "round" },
      });
      expect(shape).not.toHaveProperty("pressures");
      expect(shape).not.toHaveProperty("points");
      expect(drawing.paths).toEqual([next]);

      drawing.undo();
      expect(drawing.paths[0]).toBe(stroke);
      expect(Object.values(store.getScene().shapes)[0]).toMatchObject({
        type: "stroke",
        pressures: [0.2, 0.9, 0.4],
      });
    });

    it("makes the selected shape the new Path2D, with a select event", () => {
      const { drawing, selects } = setup();
      const square = drawing.add(SQUARE, { fillStyle: "#36c" });
      drawing.select(square);
      selects.length = 0;

      const next = drawing.update(square, { shape: "M0 0L9 9" }) as Path2D;
      expect(drawing.selected).toBe(next);
      expect(selects).toEqual([next]);
    });

    it("does nothing for the same path data: no undo step, no change event", () => {
      const { drawing, changes } = setup();
      const square = drawing.add(SQUARE, { fillStyle: "#36c" });
      const line = drawing.add("m 10 20 l 5 5");
      changes.length = 0;
      const before = JSON.stringify(drawing);

      expect(drawing.update(square, { shape: SQUARE })).toBe(square);
      expect(drawing.update(square, { shape: drawing.get(square)?.d as string })).toBe(square);
      expect(drawing.update(line, { shape: "m 10 20 l 5 5" })).toBe(line);
      expect(drawing.update(line, { shape: drawing.get(line)?.d as string })).toBe(line);
      expect(changes).toEqual([]);
      expect(JSON.stringify(drawing)).toBe(before);
      expect(drawing.paths).toEqual([square, line]);

      drawing.undo();
      expect(drawing.paths).toEqual([square]);
    });

    it("does nothing for the path data of a stroke it already has", () => {
      const { drawing } = setupWith({
        type: "stroke",
        id: "s1",
        z: "a1",
        points: [10, 10, 50, 40, 90, 10],
        pressures: [0.2, 0.9, 0.4],
        style: { strokeStyle: "#c33" },
      });
      const stroke = drawing.paths[0] as Path2D;
      let changed = 0;
      drawing.addEventListener("change", () => changed++);
      expect(drawing.update(stroke, { shape: drawing.get(stroke)?.d as string })).toBe(stroke);
      expect(drawing.paths[0]).toBe(stroke);
      expect(changed).toBe(0);
    });

    it("throws a validation error with the place, and writes nothing, for wrong path data", () => {
      const { drawing, changes } = setup();
      const square = drawing.add(SQUARE, { fillStyle: "#36c" });
      changes.length = 0;
      const before = JSON.stringify(drawing);

      for (const [d, at] of [
        ["M10 10L20", "at the end of the path data"],
        ["M10 10X20 20", "at character 7 of 12"],
        ["L10 10", "at character 1 of 6"],
      ] as const) {
        const error = catches(() => drawing.update(square, { shape: d }));
        expect(isValidationError(error)).toBe(true);
        if (!isValidationError(error)) throw error;
        expect(error.message).toContain(at);
        expect(error.issues[0]?.path).toBe("d");
      }
      expect(changes).toEqual([]);
      expect(JSON.stringify(drawing)).toBe(before);
      expect(drawing.paths).toEqual([square]);
      expect(drawing.canUndo).toBe(true);
      drawing.undo();
      expect(drawing.paths).toEqual([]);
    });

    it("throws TypeError for something that is neither a string nor a function", () => {
      const { drawing } = setup();
      const square = drawing.add(SQUARE);
      expect(
        catches(() => drawing.update(square, { shape: new Path2D() as never })),
      ).toBeInstanceOf(TypeError);
    });

    it("returns undefined and writes nothing for a Path2D that is not in the drawing", () => {
      const { drawing, changes } = setup();
      const square = drawing.add(SQUARE);
      changes.length = 0;
      expect(drawing.update(new Path2D(SQUARE), { shape: "M0 0L1 1" })).toBeUndefined();
      drawing.remove(square);
      changes.length = 0;
      expect(drawing.update(square, { shape: "M0 0L1 1" })).toBeUndefined();
      expect(changes).toEqual([]);
      expect(drawing.paths).toEqual([]);
    });

    it("keeps the topmost z after other shapes were added later", () => {
      const id = "s1";
      const store = fakeStore(
        [{ type: "path", id, z: "a1", d: SQUARE, style: { fillStyle: "#000" } }],
        {
          width: 800,
          height: 600,
        },
      );
      const drawing = attachDrawingToStore(page(), store as never);
      cleanup.push(() => drawing.destroy());
      drawing.add("M0 0L1 1", { strokeStyle: "#000" });
      const before = store.getScene().shapes[id]?.z;
      drawing.update(drawing.paths[0] as Path2D, { shape: "M0 0L2 2" });
      expect(store.getScene().shapes[id]?.z).toBe(before);
    });
  });
});

describe("drawing.update({ style })", () => {
  type Tool = NonNullable<Drawing["tool"]>;
  const asTool = (tool: FakeTool): Tool => tool as unknown as Tool;

  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0)) f();
  });

  type Rgba = [number, number, number, number];

  function setup() {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;left:20px;top:30px;width:400px;aspect-ratio:800/600";
    document.body.append(canvas);
    canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
    let probeAt: [number, number] = [0, 0];
    let seen: Rgba = [0, 0, 0, 0];
    const drawing = draw(canvas, {
      width: 800,
      height: 600,
      afterDraw(ctx) {
        const k = canvas.width / 800;
        const x = Math.round(probeAt[0] * k);
        const y = Math.round(probeAt[1] * k);
        const { data } = ctx.getImageData(x, y, 1, 1);
        seen = [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0, data[3] ?? 0];
      },
    });
    cleanup.push(() => {
      drawing.destroy();
      canvas.remove();
    });
    const changes: number[] = [];
    drawing.addEventListener("change", () => changes.push(drawing.paths.length));
    return {
      canvas,
      drawing,
      changes,
      pixel(x: number, y: number): Rgba {
        probeAt = [x, y];
        drawing.redraw();
        return seen;
      },
    };
  }

  function fire(
    canvas: HTMLCanvasElement,
    type: string,
    x: number,
    y: number,
    init: PointerEventInit = {},
  ): void {
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType: "mouse",
        button: 0,
        clientX: 20 + x / 2,
        clientY: 30 + y / 2,
        ...init,
      }),
    );
  }

  function drag(canvas: HTMLCanvasElement, from: [number, number], to: [number, number]): void {
    fire(canvas, "pointerdown", ...from);
    fire(canvas, "pointermove", ...to);
    fire(canvas, "pointerup", ...to);
  }

  const RED: Rgba = [204, 51, 51, 255];
  const BLUE: Rgba = [51, 102, 204, 255];
  const NOTHING: Rgba = [0, 0, 0, 0];
  const SQUARE = "M100 100L300 100L300 300L100 300Z";

  function catches(fn: () => unknown): unknown {
    try {
      fn();
    } catch (error) {
      return error;
    }
    return undefined;
  }

  function undoAll(drawing: { canUndo: boolean; undo(): void }): number {
    let steps = 0;
    while (drawing.canUndo) {
      drawing.undo();
      steps++;
    }
    return steps;
  }

  describe("drawing.update({ style })", () => {
    it("changes the color of a shape that add made, and the picture, toSVG and toJSON show it", () => {
      const { drawing, pixel } = setup();
      const square = drawing.add(SQUARE, { fillStyle: "#3366cc" });
      expect(pixel(200, 200)).toEqual(BLUE);

      expect(drawing.update(square, { style: { fillStyle: "#cc3333" } })).toBe(square);

      expect(pixel(200, 200)).toEqual(RED);
      expect(drawing.get(square)?.style).toEqual({ fillStyle: "#cc3333" });
      expect(drawing.toSVG()).toContain("#cc3333");
      expect(drawing.toSVG()).not.toContain("#3366cc");
      expect(JSON.stringify(drawing)).toContain("#cc3333");
      expect(JSON.stringify(drawing)).not.toContain("#3366cc");
    });

    it("changes the color and the width of a line that add made", () => {
      const { drawing, pixel } = setup();
      const line = drawing.add("M100 300L500 300", { strokeStyle: "#3366cc", lineWidth: 4 });
      expect(pixel(300, 300)).toEqual(BLUE);
      expect(pixel(300, 312)).toEqual(NOTHING);

      drawing.update(line, { style: { strokeStyle: "#cc3333", lineWidth: 40 } });

      expect(pixel(300, 300)).toEqual(RED);
      expect(pixel(300, 312)).toEqual(RED);
      expect(pixel(300, 330)).toEqual(NOTHING);
      expect(drawing.get(line)?.style).toEqual({ strokeStyle: "#cc3333", lineWidth: 40 });
      expect(drawing.toSVG()).toContain('stroke-width="40"');
    });

    it("changes a rectangle that a box tool drew, and keeps the rest of its style", () => {
      const { drawing, canvas, pixel } = setup();
      drawing.tool = asTool(boxTool({ strokeStyle: "#3366cc", lineWidth: 4 }));
      drag(canvas, [100, 100], [400, 300]);
      const rect = drawing.paths[0] as Path2D;
      const before = drawing.get(rect)?.style as PathStyle;
      expect(pixel(250, 100)).toEqual(BLUE);

      expect(drawing.update(rect, { style: { strokeStyle: "#cc3333", lineWidth: 30 } })).toBe(rect);

      expect(pixel(250, 100)).toEqual(RED);
      expect(pixel(250, 112)).toEqual(RED);
      expect(drawing.get(rect)?.style).toEqual({
        ...before,
        strokeStyle: "#cc3333",
        lineWidth: 30,
      });
    });

    it("changes a stroke that a stroke tool drew with a pen, and keeps its cap and join", () => {
      const { drawing, canvas, pixel } = setup();
      drawing.tool = asTool(strokeTool({ strokeStyle: "#3366cc", lineWidth: 10 }));
      const pen = (pressure: number): PointerEventInit => ({ pointerType: "pen", pressure });
      fire(canvas, "pointerdown", 100, 300, pen(0.9));
      fire(canvas, "pointermove", 300, 300, pen(0.9));
      fire(canvas, "pointerup", 500, 300, pen(0));
      drawing.tool = null;
      const stroke = drawing.paths[0] as Path2D;
      expect(drawing.get(stroke)?.style).toMatchObject({
        strokeStyle: "#3366cc",
        lineCap: "round",
        lineJoin: "round",
      });
      expect(pixel(300, 300)).toEqual(BLUE);
      expect(pixel(300, 322)).toEqual(NOTHING);

      drawing.update(stroke, { style: { strokeStyle: "#cc3333", lineWidth: 60 } });

      expect(pixel(300, 300)).toEqual(RED);
      expect(pixel(300, 322)).toEqual(RED);
      expect(drawing.get(stroke)?.style).toEqual({
        strokeStyle: "#cc3333",
        lineWidth: 60,
        lineCap: "round",
        lineJoin: "round",
      });
      expect(drawing.toSVG()).toContain('stroke-width="60"');
      const saved = JSON.parse(JSON.stringify(drawing)) as {
        shapes: Record<string, { pressures?: number[]; style: PathStyle }>;
      };
      const [shape] = Object.values(saved.shapes);
      expect(shape?.style.lineWidth).toBe(60);
      expect(shape?.pressures).toBeUndefined();
    });

    it("lays the style over the one the shape has: the others stay, undefined removes", () => {
      const { drawing, pixel } = setup();
      const shape = drawing.add(SQUARE, {
        fillStyle: "#3366cc",
        strokeStyle: "#111111",
        lineWidth: 8,
        lineDash: [10, 5],
      });

      drawing.update(shape, { style: { strokeStyle: "#cc3333" } });
      expect(drawing.get(shape)?.style).toEqual({
        fillStyle: "#3366cc",
        strokeStyle: "#cc3333",
        lineWidth: 8,
        lineDash: [10, 5],
      });

      drawing.update(shape, { style: { fillStyle: undefined, lineDash: undefined } });
      expect(drawing.get(shape)?.style).toEqual({ strokeStyle: "#cc3333", lineWidth: 8 });
      expect(Object.keys(drawing.get(shape)?.style as object).sort()).toEqual([
        "lineWidth",
        "strokeStyle",
      ]);
      expect(pixel(200, 200)).toEqual(NOTHING);
      expect(pixel(200, 100)).toEqual(RED);
      expect(JSON.stringify(drawing)).not.toContain("fillStyle");
      expect(drawing.toSVG()).toContain('fill="none"');
    });

    it("is one undo step; undo gives the old style and redo the new one; the Path2D stays", () => {
      const { drawing, pixel, changes } = setup();
      const a = drawing.add(SQUARE, { fillStyle: "#3366cc" });
      const b = drawing.add("M400 100L500 100", { strokeStyle: "#111111", lineWidth: 6 });
      const paths = [...drawing.paths];
      changes.length = 0;

      expect(drawing.update(a, { style: { fillStyle: "#cc3333" } })).toBe(a);
      expect(changes).toHaveLength(1);
      expect(drawing.paths).toEqual(paths);
      expect(drawing.paths[0]).toBe(a);
      expect(drawing.paths[1]).toBe(b);
      expect(pixel(200, 200)).toEqual(RED);

      drawing.undo();
      expect(drawing.get(a)?.style).toEqual({ fillStyle: "#3366cc" });
      expect(drawing.paths).toEqual(paths);
      expect(drawing.paths[0]).toBe(a);
      expect(pixel(200, 200)).toEqual(BLUE);

      drawing.redo();
      expect(drawing.get(a)?.style).toEqual({ fillStyle: "#cc3333" });
      expect(drawing.paths[0]).toBe(a);
      expect(pixel(200, 200)).toEqual(RED);
      expect(drawing.canRedo).toBe(false);

      expect(undoAll(drawing)).toBe(3);
    });

    it("keeps the Path2D usable: pathAt, a move and remove after the restyle", () => {
      const { drawing, canvas } = setup();
      const square = drawing.add(SQUARE, { fillStyle: "#3366cc" });
      drawing.update(square, { style: { fillStyle: "#cc3333" } });
      expect(drawing.pathAt(200, 200)).toBe(square);
      expect(drawing.get(square)?.transform).toBeInstanceOf(DOMMatrix);

      drawing.tool = asTool(pickTool());
      drag(canvas, [200, 200], [300, 250]);
      expect(drawing.paths).toEqual([square]);
      expect(drawing.get(square)?.transform.e).toBe(100);
      expect(drawing.get(square)?.style).toEqual({ fillStyle: "#cc3333" });

      expect(drawing.remove(square)).toBe(true);
      expect(drawing.paths).toEqual([]);
    });

    it("throws an error isValidationError recognizes, and writes nothing, for a bad style", () => {
      const { drawing, changes } = setup();
      const square = drawing.add(SQUARE, { fillStyle: "#3366cc", lineWidth: 3 });
      const before = JSON.stringify(drawing);
      changes.length = 0;

      const bad = [
        { lineWidth: -1 },
        { globalAlpha: 2 },
        { lineCap: "pointy" },
        { strokeStyle: 5 },
        { lineDash: [1, -1] },
        { colour: "#fff" },
        { colour: undefined },
        "fillStyle",
      ];
      for (const style of bad) {
        const error = catches(() => drawing.update(square, { style: style as PathStyle }));
        expect(isValidationError(error), JSON.stringify(style)).toBe(true);
      }
      const mixed = catches(() =>
        drawing.update(square, { style: { fillStyle: "#cc3333", lineWidth: -1 } }),
      );
      expect(isValidationError(mixed)).toBe(true);
      if (isValidationError(mixed)) expect(mixed.issues[0]?.path).toBe("style.lineWidth");

      expect(JSON.stringify(drawing)).toBe(before);
      expect(drawing.get(square)?.style).toEqual({ fillStyle: "#3366cc", lineWidth: 3 });
      expect(changes).toEqual([]);
      expect(drawing.canRedo).toBe(false);
      expect(undoAll(drawing)).toBe(1);
    });

    it("returns false, and changes nothing, for a Path2D that is not in the drawing", () => {
      const { drawing, changes } = setup();
      const other = setup().drawing;
      const square = drawing.add(SQUARE, { fillStyle: "#3366cc" });
      const foreign = other.add(SQUARE, { fillStyle: "#3366cc" });
      const removed = drawing.add("M0 0L10 10", { strokeStyle: "#111" });
      drawing.remove(removed);
      changes.length = 0;

      expect(drawing.update(foreign, { style: { fillStyle: "#cc3333" } })).toBeUndefined();
      expect(drawing.update(removed, { style: { fillStyle: "#cc3333" } })).toBeUndefined();
      expect(
        drawing.update(new Path2D(SQUARE), { style: { fillStyle: "#cc3333" } }),
      ).toBeUndefined();
      expect(other.get(foreign)?.style).toEqual({ fillStyle: "#3366cc" });
      expect(drawing.get(square)?.style).toEqual({ fillStyle: "#3366cc" });
      expect(changes).toEqual([]);
    });

    it("does nothing for the style the shape already has: true, no undo step, no change event", () => {
      const { drawing, changes } = setup();
      const line = drawing.add("M100 100L300 100", {
        strokeStyle: "#111111",
        lineWidth: 4,
        lineDash: [8, 4],
      });
      changes.length = 0;

      expect(drawing.update(line, { style: {} })).toBe(line);
      expect(drawing.update(line, { style: { strokeStyle: "#111111" } })).toBe(line);
      expect(drawing.update(line, { style: { lineWidth: 4, lineDash: [8, 4] } })).toBe(line);
      expect(drawing.update(line, { style: { fillStyle: undefined } })).toBe(line);
      expect(changes).toEqual([]);
      expect(undoAll(drawing)).toBe(1);
    });

    it("copies what it is given: changing the style or its lineDash afterwards changes nothing", () => {
      const { drawing } = setup();
      const line = drawing.add("M100 100L300 100", { strokeStyle: "#111111" });
      const dash = [8, 4];
      const style: PathStyle = { lineDash: dash };
      drawing.update(line, { style });
      dash.push(99);
      expect(drawing.get(line)?.style).toEqual({ strokeStyle: "#111111", lineDash: [8, 4] });
    });
  });
});

describe("drawing.update({ transform })", () => {
  type Tool = NonNullable<Drawing["tool"]>;
  const asTool = (tool: FakeTool): Tool => tool as unknown as Tool;

  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0).reverse()) f();
  });

  const LEFT = 20;
  const TOP = 30;
  const CSS_WIDTH = 400;
  const CSS_HEIGHT = 300;
  const DRAWING_WIDTH = 800;
  const DRAWING_HEIGHT = 600;
  const UNITS_PER_CSS_PX = DRAWING_WIDTH / CSS_WIDTH;
  const clientOf = (x: number, y: number) => ({
    clientX: LEFT + x / UNITS_PER_CSS_PX,
    clientY: TOP + y / UNITS_PER_CSS_PX,
  });

  const RECT = "M100 100L300 100L300 200L100 200Z";
  const RECT_STYLE = { strokeStyle: "#000", lineWidth: 2 };

  interface SavedShape {
    d?: string;
    transform?: number[];
  }

  function setup(options: DrawOptions = {}) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = `position:fixed;left:${LEFT}px;top:${TOP}px;width:${CSS_WIDTH}px;height:${CSS_HEIGHT}px`;
    document.body.append(canvas);
    canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
    cleanup.push(() => canvas.remove());
    const drawing = draw(canvas, {
      width: DRAWING_WIDTH,
      height: DRAWING_HEIGHT,
      ...options,
    });
    cleanup.push(() => drawing.destroy());
    const changes: string[] = [];
    drawing.addEventListener("change", () => changes.push("change"));
    const pointer = (
      type: string,
      at: { x: number; y: number },
      init: PointerEventInit = {},
    ): boolean =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          buttons: 1,
          ...clientOf(at.x, at.y),
          ...init,
        }),
      );
    const drag = (from: { x: number; y: number }, to: { x: number; y: number }, init = {}) => {
      pointer("pointerdown", from, init);
      pointer("pointermove", to, init);
      pointer("pointerup", to, init);
    };
    const shapes = () =>
      Object.values((drawing.toJSON() as unknown as { shapes: Record<string, SavedShape> }).shapes);
    const matrixOf = (path: Path2D) => {
      const { a, b, c, d, e, f } = (
        drawing.get(path) as NonNullable<ReturnType<typeof drawing.get>>
      ).transform;
      return [a, b, c, d, e, f];
    };
    return { canvas, drawing, changes, pointer, drag, shapes, matrixOf };
  }

  describe("drawing.update({ transform })", () => {
    it("moves and resizes a shape as one undo step, and the shape keeps its Path2D", () => {
      const { drawing, changes, matrixOf } = setup();
      const path = drawing.add(RECT, RECT_STYLE);
      changes.length = 0;
      expect(drawing.update(path, { transform: { a: 2, d: 2, e: 10, f: -20 } })).toBe(path);
      expect(drawing.paths).toEqual([path]);
      expect(matrixOf(path)).toEqual([2, 0, 0, 2, 10, -20]);
      expect(changes).toEqual(["change"]);
      drawing.undo();
      expect(matrixOf(path)).toEqual([1, 0, 0, 1, 0, 0]);
      expect(drawing.paths).toEqual([path]);
      drawing.redo();
      expect(matrixOf(path)).toEqual([2, 0, 0, 2, 10, -20]);
    });

    it("takes a DOMMatrix, and the line width is drawn and saved scaled with the shape", () => {
      const { drawing, matrixOf } = setup();
      const path = drawing.add("M10 10L20 10", RECT_STYLE);
      drawing.update(path, { transform: new DOMMatrix().translate(5, 0).scale(3) });
      expect(matrixOf(path)).toEqual([3, 0, 0, 3, 5, 0]);
      expect(drawing.toSVG()).toContain('transform="matrix(3 0 0 3 5 0)"');
    });

    it("does nothing for the transform the shape has, and back to the identity removes it", () => {
      const { drawing, changes, shapes } = setup();
      const path = drawing.add(RECT, RECT_STYLE);
      changes.length = 0;
      expect(drawing.update(path, { transform: {} })).toBe(path);
      expect(changes).toEqual([]);
      drawing.update(path, { transform: { a: 2, d: 2 } });
      drawing.update(path, { transform: { a: 2, d: 2 } });
      expect(changes).toEqual(["change"]);
      drawing.update(path, { transform: new DOMMatrix() });
      expect(shapes()[0]?.transform).toBeUndefined();
    });

    it.each([
      ["a rotation", { a: 0, b: 1, c: -1, d: 0 }],
      ["a flip", { a: -1, d: -1 }],
      ["a flip of one side", { a: 1, d: -1 }],
      ["a skew", { c: 0.5 }],
      ["a stretch", { a: 2, d: 1 }],
      ["a scale of 0", { a: 0, d: 0 }],
      ["NaN", { e: Number.NaN }],
      ["Infinity", { a: Number.POSITIVE_INFINITY, d: Number.POSITIVE_INFINITY }],
      ["a string", { e: "5" as unknown as number }],
    ])("throws RangeError for %s, and writes nothing", (_, transform) => {
      const { drawing, changes } = setup();
      const path = drawing.add(RECT, RECT_STYLE);
      changes.length = 0;
      expect(() => drawing.update(path, { transform: transform })).toThrow(RangeError);
      expect(changes).toEqual([]);
      expect(drawing.canUndo).toBe(true);
      drawing.undo();
      expect(drawing.canUndo).toBe(false);
    });

    it("returns false for a shape that is not in the drawing", () => {
      const { drawing } = setup();
      expect(drawing.update(new Path2D(), { transform: { a: 2, d: 2 } })).toBeUndefined();
    });
  });

  describe("a resized shape", () => {
    function scaledLine(options: DrawOptions = {}) {
      const all = setup(options);
      const path = all.drawing.add("M0 50L100 50", RECT_STYLE);
      all.drawing.update(path, { transform: { a: 4, d: 4 } });
      return { ...all, path };
    }

    it("is hit by pathAt within the tolerance in drawing units", () => {
      const { drawing, path } = scaledLine();
      expect(drawing.pathAt(300, 207, 4)).toBe(path);
      expect(drawing.pathAt(300, 209, 4)).toBeUndefined();
    });

    it("is found by the hit tester draw gives a tool within its tolerance in drawing units", () => {
      const { drawing, drag, path } = scaledLine({ tool: asTool(eraseTool(8)) });
      drag({ x: 300, y: 213 }, { x: 310, y: 213 });
      expect(drawing.paths).toEqual([path]);
      drag({ x: 300, y: 211 }, { x: 310, y: 211 });
      expect(drawing.paths).toHaveLength(0);
      drawing.undo();
      expect(drawing.paths).toHaveLength(1);
    });

    it("is tested by the hit tester draw gives a tool with a tolerance in drawing units, too", () => {
      const { tool, presses } = recordTool();
      const { drawing, pointer } = scaledLine({ tool: asTool(tool) });
      pointer("pointerdown", { x: 200, y: 200 });
      pointer("pointerup", { x: 200, y: 200 });
      const env = presses[0]?.env;
      const scene = env?.store.getScene();
      const shape = Object.values(scene?.shapes ?? {})[0];
      expect(shape?.transform).toEqual([4, 0, 0, 4, 0, 0]);
      if (!env || !shape) throw new Error("no press");
      expect(env.hit.test(shape, 200, 203)).toBe(true);
      expect(env.hit.test(shape, 200, 205)).toBe(false);
      expect(env.hit.test(shape, 200, 211, 8)).toBe(true);
      expect(env.hit.test(shape, 200, 213, 8)).toBe(false);
      expect(env.hit.pick(scene as NonNullable<typeof scene>, 200, 211, 8)?.id).toBe(shape.id);
      expect(drawing.paths).toHaveLength(1);
    });

    it("gives a tool overlay the same size on screen, and a drag by what the pointer moved", () => {
      const picked: unknown[] = [];
      const arcs: number[] = [];
      const frames: unknown[] = [];
      const tool = pickTool({
        onPick: (path) => picked.push(path),
        overlay(ctx, scene, env) {
          const id = env.selected?.();
          const shape = id ? scene.shapes[id] : undefined;
          if (!shape) return;
          frames.push(shape.transform);
          const radius = 5 * (env.unitsPerPixel?.() ?? 1);
          ctx.beginPath();
          ctx.arc(10, 10, radius, 0, Math.PI * 2);
          arcs.push(radius * ctx.getTransform().a);
          ctx.stroke();
        },
      });
      const { drawing, drag, path, shapes } = scaledLine({ tool: asTool(tool) });
      const rect = drawing.add("M10 10L60 10L60 40L10 40Z", RECT_STYLE);
      drawing.update(rect, { transform: { a: 2, d: 2 } });
      drawing.select(rect);
      drawing.redraw();
      expect(arcs.at(-1)).toBeCloseTo(5, 6);
      expect(frames.at(-1)).toEqual([2, 0, 0, 2, 0, 0]);
      drag({ x: 60, y: 20 }, { x: 80, y: 30 });
      expect(picked).toEqual([rect]);
      expect(shapes().find((s) => s.transform?.[0] === 2)?.transform).toEqual([2, 0, 0, 2, 20, 10]);
      expect(drawing.paths[0]).toBe(path);
      expect(drawing.paths[1]).toBe(rect);
      drawing.redraw();
      expect(arcs.at(-1)).toBeCloseTo(5, 6);
    });
  });
});

describe("the order and the flags of the shapes", () => {
  type Tool = NonNullable<Drawing["tool"]>;
  const asTool = (tool: FakeTool): Tool => tool as unknown as Tool;

  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0)) f();
  });

  type Rgba = [number, number, number, number];

  function setup(data?: DrawingData) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;left:20px;top:30px;width:400px;aspect-ratio:800/600";
    document.body.append(canvas);
    canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
    let probeAt: [number, number] = [0, 0];
    let seen: Rgba = [0, 0, 0, 0];
    const drawing = draw(canvas, {
      width: 800,
      height: 600,
      data,
      afterDraw(ctx) {
        const k = canvas.width / 800;
        const { data } = ctx.getImageData(
          Math.round(probeAt[0] * k),
          Math.round(probeAt[1] * k),
          1,
          1,
        );
        seen = [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0, data[3] ?? 0];
      },
    });
    cleanup.push(() => {
      drawing.destroy();
      canvas.remove();
    });
    const events: string[] = [];
    drawing.addEventListener("change", () => events.push("change"));
    drawing.addEventListener("select", () => events.push("select"));
    return {
      canvas,
      drawing,
      events,
      pixel(x: number, y: number): Rgba {
        probeAt = [x, y];
        drawing.redraw();
        return seen;
      },
      drag(tool: Tool, points: [number, number][]): void {
        drawing.tool = tool;
        const [first, ...rest] = points as [[number, number], ...[number, number][]];
        const fire = (type: string, [x, y]: [number, number]) =>
          canvas.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              pointerId: 1,
              isPrimary: true,
              pointerType: "mouse",
              button: 0,
              buttons: type === "pointerup" ? 0 : 1,
              clientX: 20 + x / 2,
              clientY: 30 + y / 2,
            }),
          );
        fire("pointerdown", first);
        for (const p of rest) fire("pointermove", p);
        fire("pointerup", rest.at(-1) ?? first);
      },
    };
  }

  const BLUE: Rgba = [51, 102, 204, 255];
  const RED: Rgba = [204, 51, 51, 255];
  const NOTHING: Rgba = [0, 0, 0, 0];
  const SQUARE = "M100 100L300 100L300 300L100 300Z";
  const LINE = "M100 450L700 450";

  function threeSquares(drawing: ReturnType<typeof setup>["drawing"]) {
    const a = drawing.add("M0 0L10 0L10 10Z", { fillStyle: "#000" });
    const b = drawing.add("M20 0L30 0L30 10Z", { fillStyle: "#000" });
    const c = drawing.add("M40 0L50 0L50 10Z", { fillStyle: "#000" });
    return [a, b, c] as const;
  }

  describe("drawing.reorder", () => {
    it("moves a shape to an index of paths, as one undo step with one change event, and keeps its Path2D", () => {
      const { drawing, events } = setup();
      const [a, b, c] = threeSquares(drawing);
      events.length = 0;

      expect(drawing.reorder(c, 0)).toBe(true);
      expect(drawing.paths).toEqual([c, a, b]);
      expect(events).toEqual(["change"]);

      expect(drawing.reorder(c, 1)).toBe(true);
      expect(drawing.paths).toEqual([a, c, b]);

      drawing.undo();
      expect(drawing.paths).toEqual([c, a, b]);
      drawing.undo();
      expect(drawing.paths).toEqual([a, b, c]);
      drawing.redo();
      expect(drawing.paths).toEqual([c, a, b]);
      drawing.redo();
      expect(drawing.paths).toEqual([a, c, b]);
    });

    it("the new order is what is drawn, exported and saved", () => {
      const { drawing, pixel } = setup();
      const blue = drawing.add(SQUARE, { fillStyle: "#3366cc" });
      drawing.add(SQUARE, { fillStyle: "#cc3333" });
      expect(pixel(200, 200)).toEqual(RED);

      drawing.reorder(blue, 1);

      expect(pixel(200, 200)).toEqual(BLUE);
      const svg = drawing.toSVG();
      expect(svg.indexOf("#cc3333")).toBeLessThan(svg.indexOf("#3366cc"));
      const again = setup(JSON.parse(JSON.stringify(drawing)));
      expect(again.drawing.paths.map((p) => again.drawing.get(p)?.style.fillStyle)).toEqual([
        "#cc3333",
        "#3366cc",
      ]);
    });

    it("an index out of range goes to the nearest end", () => {
      const { drawing } = setup();
      const [a, b, c] = threeSquares(drawing);
      drawing.reorder(a, 99);
      expect(drawing.paths).toEqual([b, c, a]);
      drawing.reorder(a, -5);
      expect(drawing.paths).toEqual([a, b, c]);
      drawing.reorder(a, Number.POSITIVE_INFINITY);
      expect(drawing.paths).toEqual([b, c, a]);
      drawing.reorder(a, Number.NaN);
      expect(drawing.paths).toEqual([a, b, c]);
    });

    it("to the place it is already in does nothing: no undo step, no change event", () => {
      const { drawing, events } = setup();
      const [a, , c] = threeSquares(drawing);
      drawing.undo();
      drawing.redo();
      events.length = 0;
      expect(drawing.reorder(c, 2)).toBe(true);
      expect(drawing.reorder(a, -1)).toBe(true);
      expect(events).toEqual([]);
      expect(drawing.canRedo).toBe(false);
      drawing.undo();
      expect(drawing.paths).toHaveLength(2);
    });

    it("returns false for a Path2D that is not in the drawing", () => {
      const { drawing, events } = setup();
      const [a] = threeSquares(drawing);
      drawing.remove(a);
      events.length = 0;
      expect(drawing.reorder(a, 0)).toBe(false);
      expect(drawing.reorder(new Path2D(), 0)).toBe(false);
      expect(events).toEqual([]);
    });

    it("works between two shapes that have the same z (saved by two people at once)", () => {
      const shape = (id: string, z: string, x: number) => ({
        type: "path",
        id,
        z,
        d: `M${x} 0L${x + 10} 0L${x + 10} 10Z`,
        style: { fillStyle: "#000" },
      });
      const data = {
        schema: 1,
        width: 800,
        height: 600,
        shapes: {
          a: shape("a", "V", 0),
          b: shape("b", "V", 20),
          c: shape("c", "a", 40),
        },
      } as DrawingData;
      const { drawing } = setup(data);
      const [a, b, c] = drawing.paths as [Path2D, Path2D, Path2D];

      expect(drawing.reorder(c, 1)).toBe(true);

      expect(drawing.paths).toEqual([a, c, b]);
      drawing.undo();
      expect(drawing.paths).toEqual([a, b, c]);
      expect(JSON.parse(JSON.stringify(drawing))).toEqual(data);
    });
  });

  describe("drawing.get().hidden / locked and drawing.update({ hidden, locked })", () => {
    it("a shape starts shown and unlocked; update({ hidden, locked }) changes only the flags it names, as one undo step", () => {
      const { drawing, events } = setup();
      const [a] = threeSquares(drawing);
      expect(drawing.get(a)).toMatchObject({ hidden: false, locked: false });
      events.length = 0;

      expect(drawing.update(a, { hidden: true })).toBe(a);
      expect(drawing.get(a)).toMatchObject({ hidden: true, locked: false });
      expect(drawing.update(a, { locked: true })).toBe(a);
      expect(drawing.get(a)).toMatchObject({ hidden: true, locked: true });
      expect(drawing.update(a, { hidden: false, locked: false })).toBe(a);
      expect(drawing.get(a)).toMatchObject({ hidden: false, locked: false });
      expect(events).toEqual(["change", "change", "change"]);

      drawing.undo();
      expect(drawing.get(a)).toMatchObject({ hidden: true, locked: true });
      drawing.undo();
      expect(drawing.get(a)).toMatchObject({ hidden: true, locked: false });
      drawing.redo();
      expect(drawing.get(a)).toMatchObject({ hidden: true, locked: true });
      expect(drawing.paths[0]).toBe(a);
    });

    it("flags the shape already has change nothing: no undo step, no change event", () => {
      const { drawing, events } = setup();
      const [a] = threeSquares(drawing);
      drawing.update(a, { locked: true });
      drawing.undo();
      drawing.redo();
      events.length = 0;
      expect(drawing.update(a, { locked: true, hidden: false })).toBe(a);
      expect(drawing.update(a, {})).toBe(a);
      expect(drawing.update(a, { hidden: undefined })).toBe(a);
      expect(events).toEqual([]);
      expect(drawing.canRedo).toBe(false);
    });

    it("a Path2D that is not in the drawing gives undefined and false", () => {
      const { drawing, events } = setup();
      events.length = 0;
      expect(drawing.get(new Path2D())).toBeUndefined();
      expect(drawing.update(new Path2D(), { hidden: true })).toBeUndefined();
      expect(events).toEqual([]);
    });

    it("the flags are returned as a new object (changing it changes nothing)", () => {
      const { drawing } = setup();
      const [a] = threeSquares(drawing);
      const flags = drawing.get(a);
      if (flags) Object.assign(flags, { hidden: true });
      expect(drawing.get(a)).toMatchObject({ hidden: false, locked: false });
    });
  });

  describe("a hidden shape", () => {
    it("is not drawn, not in toSVG or toBlob, and not found by pathAt, but stays in paths and toJSON", async () => {
      const { drawing, pixel } = setup();
      const blue = drawing.add(SQUARE, { fillStyle: "#3366cc" });
      drawing.update(blue, { hidden: true });

      expect(pixel(200, 200)).toEqual(NOTHING);
      expect(drawing.toSVG()).not.toContain("#3366cc");
      const encoded = stubEncoder();
      await drawing.toBlob();
      expect(encoded[0]?.pixel(200, 200)).toEqual(NOTHING);
      expect(drawing.pathAt(200, 200)).toBeUndefined();
      expect(drawing.paths).toEqual([blue]);
      expect(JSON.stringify(drawing)).toContain("#3366cc");

      drawing.update(blue, { hidden: false });
      expect(pixel(200, 200)).toEqual(BLUE);
      await drawing.toBlob();
      expect(encoded[1]?.pixel(200, 200)).toEqual(BLUE);
      expect(drawing.pathAt(200, 200)).toBe(blue);
    });

    it("the shape under it is found by pathAt and by the hit tester of a tool, which a pick tool moves", () => {
      const { drawing, drag } = setup();
      const below = drawing.add(SQUARE, { fillStyle: "#cc3333" });
      const hidden = drawing.add(SQUARE, { fillStyle: "#3366cc" });
      drawing.update(hidden, { hidden: true });
      expect(drawing.pathAt(200, 200)).toBe(below);

      drag(asTool(pickTool()), [
        [200, 200],
        [250, 200],
      ]);

      expect(drawing.get(below)?.transform.e).toBe(50);
      expect(drawing.get(hidden)?.transform.e).toBe(0);
    });
  });

  describe("a locked shape", () => {
    it("is drawn and exported, but not found by pathAt", () => {
      const { drawing, pixel } = setup();
      const blue = drawing.add(SQUARE, { fillStyle: "#3366cc" });
      drawing.update(blue, { locked: true });
      expect(pixel(200, 200)).toEqual(BLUE);
      expect(drawing.toSVG()).toContain("#3366cc");
      expect(drawing.pathAt(200, 200)).toBeUndefined();
    });

    const tools: [string, () => Tool][] = [
      ["eraseTool", () => asTool(eraseTool())],
      ["eraseTool with a large radius", () => asTool(eraseTool(60))],
      ["pickTool", () => asTool(pickTool())],
      ["pickTool with a large reach", () => asTool(pickTool({ reachPx: 60 }))],
    ];
    for (const [name, tool] of tools) {
      it(`does not change when ${name} goes over it`, () => {
        const { drawing, drag, events } = setup();
        const square = drawing.add(SQUARE, { strokeStyle: "#3366cc", lineWidth: 4 });
        const line = drawing.add(LINE, { strokeStyle: "#3366cc", lineWidth: 4 });
        for (const p of [square, line]) drawing.update(p, { locked: true });
        const before = JSON.stringify(drawing);
        events.length = 0;

        for (const [from, to] of [
          [
            [100, 100],
            [200, 300],
          ],
          [
            [300, 200],
            [100, 200],
          ],
          [
            [400, 400],
            [400, 500],
          ],
          [
            [100, 450],
            [150, 500],
          ],
        ] as [number, number][][]) {
          drag(tool(), [from as [number, number], to as [number, number]]);
        }

        expect(JSON.stringify(drawing)).toBe(before);
        expect(events.filter((e) => e === "change")).toEqual([]);
        expect(drawing.selected).toBeNull();
      });
    }

    it("the same drags change the shape once it is unlocked (the drags do reach it)", () => {
      const { drawing, drag } = setup();
      const line = drawing.add(LINE, { strokeStyle: "#3366cc", lineWidth: 4 });
      drawing.update(line, { locked: true });
      drawing.update(line, { locked: false });
      drag(asTool(eraseTool(60)), [
        [400, 400],
        [400, 500],
      ]);
      expect(drawing.paths).toEqual([]);
    });

    it("remove and clear still remove hidden and locked shapes", () => {
      const { drawing } = setup();
      const [a, b, c] = threeSquares(drawing);
      drawing.update(a, { locked: true });
      drawing.update(b, { hidden: true });
      expect(drawing.remove(a)).toBe(true);
      expect(drawing.paths).toEqual([b, c]);
      drawing.clear();
      expect(drawing.paths).toEqual([]);
      drawing.undo();
      expect(drawing.paths).toEqual([b, c]);
      expect(drawing.get(b)).toMatchObject({ hidden: true, locked: false });
    });
  });

  describe("selection and the flags", () => {
    it("a hidden or locked shape cannot be selected: select returns false and the selection stays", () => {
      const { drawing, events } = setup();
      const [a, b, c] = threeSquares(drawing);
      drawing.update(a, { hidden: true });
      drawing.update(b, { locked: true });
      drawing.select(c);
      events.length = 0;
      expect(drawing.select(a)).toBe(false);
      expect(drawing.select(b)).toBe(false);
      expect(drawing.selected).toBe(c);
      expect(events).toEqual([]);
    });

    it("hiding or locking the selected shape clears the selection and fires select", () => {
      for (const flags of [{ hidden: true }, { locked: true }]) {
        const { drawing, events } = setup();
        const [a] = threeSquares(drawing);
        drawing.select(a);
        events.length = 0;
        drawing.update(a, flags);
        expect(drawing.selected).toBeNull();
        expect(events).toEqual(["select", "change"]);
      }
    });

    it("an undo or redo that hides or locks the selected shape also clears it", () => {
      const { drawing, events } = setup();
      const [a] = threeSquares(drawing);
      drawing.update(a, { locked: true });
      drawing.undo();
      expect(drawing.select(a)).toBe(true);
      events.length = 0;

      drawing.redo();

      expect(drawing.selected).toBeNull();
      expect(events).toEqual(["select", "change"]);
      drawing.undo();
      expect(drawing.selected).toBeNull();
      expect(drawing.select(a)).toBe(true);
    });

    it("reorder keeps the selection", () => {
      const { drawing, events } = setup();
      const [a] = threeSquares(drawing);
      drawing.select(a);
      events.length = 0;
      drawing.reorder(a, 2);
      expect(drawing.selected).toBe(a);
      expect(events).toEqual(["change"]);
    });

    it("the overlay of a tool is given no selected shape once the selected shape is locked or hidden", () => {
      const seen: (string | null | undefined)[] = [];
      const { tool } = recordTool({
        overlay: (_ctx, _scene, env) => void seen.push(env.selected?.()),
      });
      const { drawing } = setup();
      drawing.tool = asTool(tool);
      const [a, b] = threeSquares(drawing);
      const shownToOverlay = (): string | null | undefined => {
        seen.length = 0;
        drawing.redraw();
        return seen.at(-1);
      };

      expect(shownToOverlay()).toBeNull();
      drawing.select(a);
      expect(shownToOverlay()).toEqual(expect.any(String));

      drawing.update(a, { locked: true });
      expect(shownToOverlay()).toBeNull();
      drawing.select(b);
      expect(shownToOverlay()).toEqual(expect.any(String));
      drawing.update(b, { hidden: true });
      expect(shownToOverlay()).toBeNull();
    });
  });

  describe("saving the flags", () => {
    it("hidden and locked are saved, only when true, and read back", () => {
      const { drawing } = setup();
      const [a, b, c] = threeSquares(drawing);
      drawing.update(a, { hidden: true });
      drawing.update(b, { locked: true });
      drawing.update(c, { hidden: true, locked: true });
      drawing.update(c, { hidden: false, locked: false });
      const saved = JSON.parse(JSON.stringify(drawing));
      const shapes = Object.values(saved.shapes) as Record<string, unknown>[];
      expect(shapes.filter((s) => "hidden" in s).map((s) => s.hidden)).toEqual([true]);
      expect(shapes.filter((s) => "locked" in s).map((s) => s.locked)).toEqual([true]);

      const again = setup(saved);
      expect(again.drawing.paths.map((p) => again.drawing.get(p))).toMatchObject([
        { hidden: true, locked: false },
        { hidden: false, locked: true },
        { hidden: false, locked: false },
      ]);
      expect(JSON.parse(JSON.stringify(again.drawing))).toEqual(saved);
    });

    it("a drawing saved by 0.0.2 (no flags) is read with every shape shown and unlocked", () => {
      const { drawing } = setup(fixture as DrawingData);
      expect(drawing.paths.length).toBeGreaterThan(0);
      for (const p of drawing.paths)
        expect(drawing.get(p)).toMatchObject({ hidden: false, locked: false });
      expect(JSON.parse(JSON.stringify(drawing))).toEqual(fixture);
    });
  });
});

describe("saving and loading", () => {
  type Tool = NonNullable<Drawing["tool"]>;
  const asTool = (tool: FakeTool): Tool => tool as unknown as Tool;

  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0)) f();
  });

  function newCanvas(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;left:20px;top:30px;width:400px;aspect-ratio:800/600";
    document.body.append(canvas);
    cleanup.push(() => canvas.remove());
    return canvas;
  }

  type Options = DrawOptions;

  function attach(options: Options, canvas = newCanvas()) {
    const drawing = draw(canvas, options);
    cleanup.push(() => drawing.destroy());
    return { canvas, drawing };
  }

  const blank = () => attach({ width: 800, height: 600, background: "#fff" });

  function fire(
    canvas: HTMLCanvasElement,
    type: string,
    x: number,
    y: number,
    init: PointerEventInit = {},
  ): void {
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType: "mouse",
        button: 0,
        clientX: 20 + x / 2,
        clientY: 30 + y / 2,
        ...init,
      }),
    );
  }

  function drag(canvas: HTMLCanvasElement, from: [number, number], to: [number, number]): void {
    fire(canvas, "pointerdown", ...from);
    fire(canvas, "pointermove", ...to);
    fire(canvas, "pointerup", ...to);
  }

  const frames = async () => {
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
  };

  function inked(canvas: HTMLCanvasElement, x: number, y: number): boolean {
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const k = canvas.width / 800;
    const data = ctx.getImageData(Math.round(x * k) - 2, Math.round(y * k) - 2, 5, 5).data;
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b, a] = data.slice(i, i + 4) as unknown as [number, number, number, number];
      if (a > 200 && (r < 200 || g < 200 || b < 200)) return true;
    }
    return false;
  }

  /** A `DOMMatrix` has no own properties, so `toEqual` on it compares nothing */
  const numbers = (m: DOMMatrix | undefined) => m && [m.a, m.b, m.c, m.d, m.e, m.f];

  const STROKE_TOOL_WIDTH = 4;
  const ON_RECT_TOP_EDGE = [600, 60] as const;
  const TRIANGLE_BEFORE_MOVE = [500, 330] as const;
  const TRIANGLE_AFTER_MOVE = [560, 400] as const;
  const EMPTY_PLACE = [400, 500] as const;

  function drawPicture({ canvas, drawing }: { canvas: HTMLCanvasElement; drawing: Drawing }) {
    drawing.tool = asTool(strokeTool({ strokeStyle: "#111", lineWidth: STROKE_TOOL_WIDTH }));
    const pen = (pressure: number): PointerEventInit => ({ pointerType: "pen", pressure });
    fire(canvas, "pointerdown", 100, 100, pen(0.2));
    fire(canvas, "pointermove", 140, 130, pen(0.45));
    fire(canvas, "pointermove", 200, 120, pen(0.7));
    fire(canvas, "pointerup", 200, 120, pen(0));

    drawing.tool = asTool(strokeTool({ strokeStyle: "#c33", lineWidth: 6 }));
    fire(canvas, "pointerdown", 100, 300);
    fire(canvas, "pointermove", 180, 340);
    fire(canvas, "pointerup", 260, 300);

    drawing.tool = asTool(boxTool({ strokeStyle: "#36c", lineWidth: 3 }));
    drag(canvas, [500, 60], [700, 180]);

    const triangle = drawing.add("M450 300L550 300L500 380Z", { fillStyle: "#2a7" });
    drawing.tool = asTool(pickTool());
    drag(canvas, [...TRIANGLE_BEFORE_MOVE], [...TRIANGLE_AFTER_MOVE]);
    drawing.tool = null;

    const dashed = drawing.add("M80 500L320 500", {
      strokeStyle: "#804000",
      lineWidth: 5,
      lineCap: "square",
      lineDash: [12, 6],
      lineDashOffset: 3,
      globalAlpha: 0.75,
    });
    return { triangle, dashed };
  }

  describe("saving and loading", () => {
    it("JSON.stringify(drawing) → JSON.parse → data gives the same drawing on a new canvas", async () => {
      const first = blank();
      drawPicture(first);
      const svg = first.drawing.toSVG();
      expect(svg.match(/<path /g)).toHaveLength(5);

      const saved = JSON.stringify(first.drawing);
      expect(typeof saved).toBe("string");
      const second = attach({ data: JSON.parse(saved) });

      expect(second.drawing.toSVG()).toBe(svg);
      expect(second.drawing.paths).toHaveLength(first.drawing.paths.length);
      expect([second.drawing.width, second.drawing.height]).toEqual([800, 600]);
      expect(JSON.stringify(second.drawing)).toBe(saved);
      await frames();
      expect(inked(second.canvas, ...ON_RECT_TOP_EDGE)).toBe(true);
      expect(inked(second.canvas, ...EMPTY_PLACE)).toBe(false);
    });

    it("keeps where a moved shape is, each style, and the points and width of a stroke", () => {
      const first = blank();
      const { triangle, dashed } = drawPicture(first);
      const second = attach({ data: JSON.parse(JSON.stringify(first.drawing)) });
      const [penStroke, , , movedTriangle, dashedLine] = second.drawing.paths as [
        Path2D,
        Path2D,
        Path2D,
        Path2D,
        Path2D,
      ];

      expect(numbers(first.drawing.get(triangle)?.transform)).toEqual([1, 0, 0, 1, 60, 70]);
      expect(numbers(second.drawing.get(movedTriangle)?.transform)).toEqual([1, 0, 0, 1, 60, 70]);
      expect(second.drawing.pathAt(...TRIANGLE_AFTER_MOVE)).toBe(movedTriangle);
      expect(second.drawing.pathAt(...TRIANGLE_BEFORE_MOVE)).toBeUndefined();
      expect(second.drawing.get(dashedLine)?.style).toEqual(first.drawing.get(dashed)?.style);
      expect(second.drawing.get(dashedLine)?.style.lineDash).toEqual([12, 6]);

      expect(first.drawing.get(first.drawing.paths[0] as Path2D)?.style.lineWidth).toBe(
        STROKE_TOOL_WIDTH,
      );
      expect(second.drawing.get(penStroke)?.style.lineWidth).toBe(STROKE_TOOL_WIDTH);
      const data = JSON.parse(JSON.stringify(second.drawing)) as {
        shapes: Record<string, { type: string; points?: number[] }>;
      };
      const strokes = Object.values(data.shapes).filter((s) => s.type === "stroke");
      expect(strokes).toHaveLength(2);
      expect(strokes.every((s) => (s.points?.length ?? 0) >= 4)).toBe(true);
    });

    it("the loaded drawing starts with an empty undo history, and is edited like any other", async () => {
      const first = blank();
      const onSavedLine = [200, 100] as const;
      first.drawing.add("M100 100L300 100", { strokeStyle: "#111", lineWidth: 8 });
      first.drawing.add("M100 300L300 300", { strokeStyle: "#111", lineWidth: 8 });
      first.drawing.undo();
      expect([first.drawing.canUndo, first.drawing.canRedo]).toEqual([true, true]);

      const { canvas, drawing } = attach({ data: JSON.parse(JSON.stringify(first.drawing)) });
      expect(drawing.paths).toHaveLength(1);
      expect([drawing.canUndo, drawing.canRedo]).toEqual([false, false]);
      drawing.undo();
      expect(drawing.paths).toHaveLength(1);

      const changes: number[] = [];
      drawing.addEventListener("change", () => changes.push(drawing.paths.length));
      drawing.tool = asTool(strokeTool());
      drag(canvas, [400, 400], [500, 450]);
      expect(drawing.paths).toHaveLength(2);
      expect(changes.at(-1)).toBe(2);
      drawing.tool = asTool(eraseTool(8));
      drag(canvas, [200, 95], [200, 105]);
      expect(drawing.paths).toHaveLength(1);
      await frames();
      expect(inked(canvas, ...onSavedLine)).toBe(false);

      drawing.undo();
      drawing.undo();
      expect(drawing.paths).toHaveLength(1);
      expect(drawing.canUndo).toBe(false);
      await frames();
      expect(inked(canvas, ...onSavedLine)).toBe(true);
    });

    it("the saved size and background win over width, height and background", () => {
      const first = blank();
      first.drawing.add("M100 100L300 100", { strokeStyle: "#111" });
      const data: DrawingData = JSON.parse(JSON.stringify(first.drawing));

      const { drawing } = attach({ width: 400, height: 400, background: "#000", data });
      expect([drawing.width, drawing.height]).toEqual([800, 600]);
      expect(drawing.toSVG()).toBe(first.drawing.toSVG());
      expect(drawing.toSVG()).toContain('fill="#fff"');
    });

    it("data: undefined is the same as no data: a blank drawing of the given size", () => {
      const { drawing } = attach({ width: 400, height: 300, data: undefined });
      expect([drawing.width, drawing.height, drawing.paths.length]).toEqual([400, 300, 0]);
    });

    it("opens another saved drawing on the same canvas after destroy()", async () => {
      const onLineOfFirstDrawing = [200, 100] as const;
      const onLineOfSavedDrawing = [200, 400] as const;
      const other = blank();
      other.drawing.add("M100 400L300 400", { strokeStyle: "#111", lineWidth: 8 });
      const data: DrawingData = JSON.parse(JSON.stringify(other.drawing));

      const canvas = newCanvas();
      const before = draw(canvas, { width: 800, height: 600, background: "#fff" });
      before.add("M100 100L300 100", { strokeStyle: "#111", lineWidth: 8 });
      await frames();
      expect(inked(canvas, ...onLineOfFirstDrawing)).toBe(true);
      before.destroy();

      const { drawing } = attach({ data }, canvas);
      await frames();
      expect(drawing.paths).toHaveLength(1);
      expect(inked(canvas, ...onLineOfFirstDrawing)).toBe(false);
      expect(inked(canvas, ...onLineOfSavedDrawing)).toBe(true);
    });

    it("historyLimit and tool work together with data", () => {
      const first = blank();
      const { canvas, drawing } = attach({
        data: first.drawing.toJSON(),
        historyLimit: 1,
        tool: asTool(boxTool()),
      });
      drag(canvas, [100, 100], [200, 200]);
      drag(canvas, [300, 300], [400, 400]);
      expect(drawing.paths).toHaveLength(2);
      drawing.undo();
      drawing.undo();
      expect(drawing.paths).toHaveLength(1);
    });
  });

  describe("drawing.toJSON", () => {
    it("returns plain data: a new value on every call, sharing nothing with the drawing", () => {
      const { drawing } = blank();
      drawing.add("M100 100L300 100", { strokeStyle: "#111", lineDash: [4, 4] });
      const svg = drawing.toSVG();
      const a = drawing.toJSON();
      const b = drawing.toJSON();
      expect(a).not.toBe(b);
      expect(a).toEqual(b);
      expect(a.schema).toBe(1);
      expect(JSON.parse(JSON.stringify(a))).toEqual(a);

      const inside = a as unknown as {
        width: number;
        shapes: Record<string, { d: string; style: { lineDash: number[] } }>;
      };
      inside.width = 1;
      for (const shape of Object.values(inside.shapes)) {
        shape.d = "M0 0L1 1";
        shape.style.lineDash.push(99);
      }
      for (const id of Object.keys(inside.shapes)) delete inside.shapes[id];
      expect(drawing.toSVG()).toBe(svg);
      expect(drawing.toJSON()).toEqual(b);
    });

    it("leaves out a stroke that is still being drawn, and the preview", () => {
      const { canvas, drawing } = blank();
      drawing.add("M100 100L300 100", { strokeStyle: "#111" });
      const before = JSON.stringify(drawing);

      drawing.preview("M400 400L600 400", { strokeStyle: "#c33" });
      expect(JSON.stringify(drawing)).toBe(before);
      drawing.preview(null);

      drawing.tool = asTool(strokeTool());
      fire(canvas, "pointerdown", 400, 400);
      fire(canvas, "pointermove", 500, 450);
      expect(drawing.active).toBe(true);
      expect(JSON.stringify(drawing)).toBe(before);
      expect(drawing.paths).toHaveLength(1);

      fire(canvas, "pointerup", 500, 450);
      expect(drawing.paths).toHaveLength(2);
      const after = JSON.parse(JSON.stringify(drawing)) as { shapes: object };
      expect(Object.keys(after.shapes)).toHaveLength(2);
    });

    it("every change event of a stroke that is being drawn sees active, from the press on; the last ones do not", () => {
      const { canvas, drawing } = blank();
      drawing.add("M100 100L300 100", { strokeStyle: "#111" });
      const before = JSON.stringify(drawing);
      const seen: { active: boolean; saved: string }[] = [];
      drawing.addEventListener("change", () => {
        seen.push({ active: drawing.active, saved: JSON.stringify(drawing) });
      });

      drawing.tool = asTool(strokeTool());
      fire(canvas, "pointerdown", 400, 400);
      fire(canvas, "pointermove", 500, 450);
      fire(canvas, "pointermove", 600, 400);
      expect(seen.length).toBeGreaterThanOrEqual(3);
      expect(seen.every((s) => s.active && s.saved === before)).toBe(true);

      seen.length = 0;
      fire(canvas, "pointerup", 600, 400);
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.every((s) => !s.active)).toBe(true);
      expect(seen.at(-1)?.saved).toBe(JSON.stringify(drawing));
      expect(seen.at(-1)?.saved).not.toBe(before);
    });

    it("a press that no tool takes is not a drag: active stays false", () => {
      const { canvas, drawing } = blank();
      drawing.tool = asTool(pickTool());
      fire(canvas, "pointerdown", ...EMPTY_PLACE);
      expect(drawing.active).toBe(false);
      fire(canvas, "pointerup", ...EMPTY_PLACE);
    });

    it("follows undo and redo: it is the drawing as it is now", () => {
      const { drawing } = blank();
      const empty = JSON.stringify(drawing);
      drawing.add("M100 100L300 100", { strokeStyle: "#111" });
      const one = JSON.stringify(drawing);
      expect(one).not.toBe(empty);
      drawing.undo();
      expect(JSON.stringify(drawing)).toBe(empty);
      drawing.redo();
      expect(JSON.stringify(drawing)).toBe(one);
    });
  });

  describe("data that is not a saved drawing", () => {
    const good = () => {
      const { drawing } = blank();
      drawing.add("M100 100L300 100", { strokeStyle: "#111" });
      drawing.tool = asTool(strokeTool());
      return JSON.parse(JSON.stringify(drawing)) as {
        schema: number;
        width: number;
        shapes: Record<string, Record<string, unknown>>;
      };
    };
    const firstShape = (data: ReturnType<typeof good>) =>
      Object.values(data.shapes)[0] as Record<string, unknown>;

    function pressesTaken(): boolean[] {
      const taken: boolean[] = [];
      const listener = (event: Event): void => {
        taken.push(event.defaultPrevented);
      };
      document.body.addEventListener("pointerdown", listener);
      cleanup.push(() => document.body.removeEventListener("pointerdown", listener));
      return taken;
    }

    const cases: [name: string, make: () => unknown, where: string | RegExp][] = [
      ["null", () => null, ""],
      ["a string of JSON that was not parsed", () => JSON.stringify(good()), ""],
      ["an array", () => [good()], ""],
      ["a number", () => 1, ""],
      ["schema 0", () => ({ ...good(), schema: 0 }), "schema"],
      ["a newer schema", () => ({ ...good(), schema: 2 }), "schema"],
      ["no schema", () => ({ ...good(), schema: undefined }), "schema"],
      ["a width of 0", () => ({ ...good(), width: 0 }), "width"],
      ["no shapes", () => ({ ...good(), shapes: undefined }), "shapes"],
      ["an unknown property", () => ({ ...good(), onload: "alert(1)" }), "onload"],
      [
        "a shape of an unknown type",
        () => {
          const data = good();
          firstShape(data).type = "image";
          return data;
        },
        /^shapes\.[\w-]+\.type$/,
      ],
      [
        "a shape with a style that is not one",
        () => {
          const data = good();
          firstShape(data).style = { lineWidth: "wide" };
          return data;
        },
        /^shapes\.[\w-]+\.style\.lineWidth$/,
      ],
      [
        "a shape under another shape's key",
        () => {
          const data = good();
          firstShape(data).id = "someone-else";
          return data;
        },
        /^shapes\.[\w-]+\.id$/,
      ],
    ];

    for (const [name, make, where] of cases) {
      it(`${name}: throws a ValidationError that says where, and leaves the canvas alone`, () => {
        const data = make();
        const canvas = newCanvas();
        canvas.style.touchAction = "pan-y";
        const style = canvas.getAttribute("style");
        const size = [canvas.width, canvas.height];
        const taken = pressesTaken();

        let thrown: unknown;
        try {
          draw(canvas, { data: data as DrawingData, tool: asTool(strokeTool()) });
        } catch (error) {
          thrown = error;
        }
        expect(isValidationError(thrown)).toBe(true);
        if (!isValidationError(thrown)) return;
        expect(thrown.name).toBe("ValidationError");
        const places = thrown.issues.map((issue) => issue.path);
        if (typeof where === "string") expect(places).toContain(where);
        else expect(places.some((place) => where.test(place))).toBe(true);
        expect(thrown.message).not.toMatch(/\bScene\b/);

        expect(canvas.style.touchAction).toBe("pan-y");
        expect(canvas.getAttribute("style")).toBe(style);
        expect([canvas.width, canvas.height]).toEqual(size);
        fire(canvas, "pointerdown", 100, 100);
        fire(canvas, "pointerup", 100, 100);
        expect(taken).toEqual([false]);
      });
    }

    it("the same options attach once the data is good", () => {
      const taken = pressesTaken();
      const { canvas, drawing } = attach({
        data: good() as DrawingData,
        tool: asTool(strokeTool()),
      });
      expect(canvas.style.touchAction).toBe("none");
      expect(drawing.paths).toHaveLength(1);
      fire(canvas, "pointerdown", 100, 100);
      fire(canvas, "pointerup", 100, 100);
      expect(taken).toEqual([true]);
      expect(drawing.paths).toHaveLength(2);
    });

    it("data on a canvas without a CSS size is not a TypeError", () => {
      const canvas = document.createElement("canvas");
      const drawing = draw(canvas, { data: good() as DrawingData });
      cleanup.push(() => drawing.destroy());
      expect([drawing.width, drawing.height]).toEqual([800, 600]);
    });

    it("changing the value after attaching does not change the drawing", () => {
      const data = good();
      const { drawing } = attach({ data });
      const svg = drawing.toSVG();
      data.width = 1;
      firstShape(data).d = "M0 0L1 1";
      for (const id of Object.keys(data.shapes)) delete data.shapes[id];
      expect(drawing.toSVG()).toBe(svg);
      expect(drawing.paths).toHaveLength(1);
    });
  });

  describe("the schema 1 sample (src/core/__fixtures__/drawing-schema-1.json)", () => {
    it("attaches, draws its six shapes, and saves as the same JSON", async () => {
      const { canvas, drawing } = attach({ data: fixture });
      expect(drawing.paths).toHaveLength(6);
      expect([drawing.width, drawing.height]).toEqual([800, 600]);
      expect(drawing.toSVG().match(/<path /g)).toHaveLength(6);
      expect(JSON.parse(JSON.stringify(drawing))).toEqual(fixture);
      await frames();
      const insideMovedTriangle = [560, 410] as const;
      const whereTriangleWasSaved = [500, 330] as const;
      const onTap = [400, 100] as const;
      const tap = drawing.paths[2];
      expect(inked(canvas, ...ON_RECT_TOP_EDGE)).toBe(true);
      expect(inked(canvas, ...insideMovedTriangle)).toBe(true);
      expect(inked(canvas, ...whereTriangleWasSaved)).toBe(false);
      expect(drawing.pathAt(...onTap)).toBe(tap);
    });
  });
});

describe("the color, the width and the fill of a new line", () => {
  type Tool = NonNullable<Drawing["tool"]>;
  const asTool = (tool: FakeTool): Tool => tool as unknown as Tool;

  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0)) f();
  });

  function setup(options: DrawOptions = {}) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;left:20px;top:30px;width:400px;aspect-ratio:800/600";
    document.body.append(canvas);
    canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
    cleanup.push(() => canvas.remove());
    const drawing = draw(canvas, { width: 800, height: 600, ...options });
    cleanup.push(() => drawing.destroy());
    const changes: string[] = [];
    drawing.addEventListener("change", () => changes.push("change"));
    const fire = (type: string, x: number, y: number): void => {
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          clientX: 20 + x / 2,
          clientY: 30 + y / 2,
        }),
      );
    };
    const drag = (between?: () => void) => {
      fire("pointerdown", 100, 100);
      fire("pointermove", 200, 150);
      between?.();
      fire("pointermove", 300, 300);
      fire("pointerup", 300, 300);
      const last = drawing.paths.at(-1);
      return last && drawing.get(last)?.style;
    };
    return { drawing, drag, changes };
  }

  const TOOLS = {
    "a stroke (like penTool)": (o?: { strokeStyle?: string; lineWidth?: number }) =>
      asTool(strokeTool(o)),
    "a line (like lineTool)": (o?: { strokeStyle?: string; lineWidth?: number }) =>
      asTool(segmentTool(o)),
    "a box (like shapeTool)": (o?: { strokeStyle?: string; lineWidth?: number }) =>
      asTool(boxTool(o)),
  } as const;

  describe.each(Object.entries(TOOLS))("drawing.color and drawing.lineWidth with %s", (_, make) => {
    it("the next line has them", () => {
      const { drawing, drag } = setup({ tool: make() });
      drawing.color = "#e03131";
      drawing.lineWidth = 9;
      expect(drag()).toMatchObject({ strokeStyle: "#e03131", lineWidth: 9 });
    });

    it("a tool made with its own strokeStyle and lineWidth keeps them", () => {
      const { drawing, drag } = setup({ tool: make({ strokeStyle: "#111", lineWidth: 3 }) });
      drawing.color = "#e03131";
      drawing.lineWidth = 9;
      expect(drag()).toMatchObject({ strokeStyle: "#111", lineWidth: 3 });
    });

    it("the line being drawn keeps the color and the width it started with", () => {
      const { drawing, drag } = setup({ tool: make() });
      drawing.color = "#1971c2";
      const style = drag(() => {
        drawing.color = "#e03131";
        drawing.lineWidth = 9;
      });
      expect(style).toMatchObject({ strokeStyle: "#1971c2", lineWidth: 2 });
      expect(drag()).toMatchObject({ strokeStyle: "#e03131", lineWidth: 9 });
    });
  });

  describe("drawing.color and drawing.lineWidth", () => {
    it('are "#000" and 2 by default, and the options of draw set them', () => {
      expect(setup().drawing).toMatchObject({ color: "#000", lineWidth: 2 });
      const { drawing, drag } = setup({
        tool: asTool(strokeTool()),
        color: "#2f9e44",
        lineWidth: 6,
      });
      expect(drawing).toMatchObject({ color: "#2f9e44", lineWidth: 6 });
      expect(drag()).toMatchObject({ strokeStyle: "#2f9e44", lineWidth: 6 });
    });

    it('do not change the shapes already drawn, and make no undo step and no "change" event', () => {
      const { drawing, drag, changes } = setup({ tool: asTool(strokeTool()) });
      drag();
      const [shape] = drawing.paths as [Path2D];
      changes.length = 0;

      drawing.color = "#e03131";
      drawing.lineWidth = 9;

      expect(changes).toEqual([]);
      expect(drawing.get(shape)?.style).toMatchObject({ strokeStyle: "#000", lineWidth: 2 });
      drawing.undo();
      expect(drawing.paths).toEqual([]);
      expect(drawing.canUndo).toBe(false);
      expect(drawing).toMatchObject({ color: "#e03131", lineWidth: 9 });
    });

    it("lineWidth that is not a finite number greater than 0 throws TypeError or RangeError and keeps the width", () => {
      const { drawing } = setup();
      drawing.lineWidth = 4;
      for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(() => {
          drawing.lineWidth = bad;
        }, String(bad)).toThrow(RangeError);
        expect(() => setup({ lineWidth: bad }), String(bad)).toThrow(RangeError);
      }
      for (const bad of ["5", null]) {
        expect(() => {
          drawing.lineWidth = bad as unknown as number;
        }, String(bad)).toThrow(TypeError);
        expect(() => setup({ lineWidth: bad as unknown as number }), String(bad)).toThrow(
          TypeError,
        );
      }
      expect(drawing.lineWidth).toBe(4);
    });

    it("color that is not a string throws TypeError and > 200 chars throws RangeError", () => {
      const { drawing } = setup();
      drawing.color = "red";
      for (const bad of [null, undefined, 0, {}]) {
        expect(() => {
          drawing.color = bad as string;
        }, String(bad)).toThrow(TypeError);
      }
      expect(() => setup({ color: 0 as unknown as string })).toThrow(TypeError);
      expect(() => {
        drawing.color = "a".repeat(201);
      }).toThrow(RangeError);
      expect(() => setup({ color: "a".repeat(201) })).toThrow(RangeError);
      expect(drawing.color).toBe("red");
    });
  });

  describe("drawing.fill", () => {
    it("defaults to null, can be set by draw options and cleared with null", () => {
      expect(setup().drawing.fill).toBeNull();
      expect(setup({ fill: null }).drawing.fill).toBeNull();
      const { drawing, drag } = setup({ tool: asTool(boxTool()), fill: "#ffd43b" });
      expect(drawing.fill).toBe("#ffd43b");
      expect(drag()).toMatchObject({ strokeStyle: "#000", fillStyle: "#ffd43b" });
      drawing.fill = "#2f9e44";
      expect(drawing.fill).toBe("#2f9e44");
      expect(drag()).toMatchObject({ fillStyle: "#2f9e44" });
      drawing.fill = null;
      expect(drawing.fill).toBeNull();
      expect(drag()?.fillStyle).toBeUndefined();
    });

    it('does not change existing shapes, and makes no undo step and no "change" event', () => {
      const { drawing, drag, changes } = setup({ tool: asTool(boxTool()) });
      drag();
      const [shape] = drawing.paths as [Path2D];
      changes.length = 0;

      drawing.fill = "#e03131";

      expect(changes).toEqual([]);
      expect(drawing.get(shape)?.style.fillStyle).toBeUndefined();
      drawing.undo();
      expect(drawing.paths).toEqual([]);
      expect(drawing.canUndo).toBe(false);
      expect(drawing.fill).toBe("#e03131");
    });

    it("a tool reads it when the press starts, and the fill changed during a drag goes to the next shape", () => {
      const { drawing, drag } = setup({ tool: asTool(boxTool()), fill: "#1971c2" });
      const first = drag(() => {
        drawing.fill = "#e03131";
      });
      expect(first?.fillStyle).toBe("#1971c2");
      expect(drag()?.fillStyle).toBe("#e03131");
    });

    it("throws TypeError for non-string/non-null and RangeError for > 200 chars, keeping the value", () => {
      const { drawing } = setup();
      drawing.fill = "#36c";
      for (const bad of [undefined, 0, {}]) {
        expect(() => {
          drawing.fill = bad as string | null;
        }, String(bad)).toThrow(TypeError);
      }
      expect(() => setup({ fill: 0 as unknown as string })).toThrow(TypeError);
      expect(() => {
        drawing.fill = "a".repeat(201);
      }).toThrow(RangeError);
      expect(() => setup({ fill: "a".repeat(201) })).toThrow(RangeError);
      expect(drawing.fill).toBe("#36c");
    });

    it("is a no-op after destroy()", () => {
      const { drawing } = setup({ fill: "#36c" });
      drawing.destroy();
      expect(() => {
        drawing.fill = "#f00";
      }).not.toThrow();
      expect(drawing.fill).toBe("#36c");
    });
  });
});

describe("pen, touch and mouse input", () => {
  type Tool = NonNullable<Drawing["tool"]>;
  const asTool = (tool: FakeTool): Tool => tool as unknown as Tool;

  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0).reverse()) f();
  });

  const LEFT = 20;
  const TOP = 30;
  const SHOWN_WIDTH = 400;

  function setup(options: { touchAction?: string; tool?: FakeTool } = {}) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = `position:fixed;left:${LEFT}px;top:${TOP}px;width:${SHOWN_WIDTH}px;aspect-ratio:800/600`;
    if (options.touchAction) canvas.style.touchAction = options.touchAction;
    document.body.append(canvas);
    const drawing = draw(canvas, {
      width: 800,
      height: 600,
      background: "#ffffff",
      tool: asTool(options.tool ?? strokeTool({ strokeStyle: "#111111", lineWidth: 10 })),
    });
    cleanup.push(() => {
      drawing.destroy();
      canvas.remove();
    });
    return { canvas, drawing };
  }

  interface Pointer {
    pointerType: "pen" | "touch" | "mouse";
    pointerId: number;
    isPrimary: boolean;
    button: number;
    buttons: number;
  }

  const pen: Pointer = { pointerType: "pen", pointerId: 7, isPrimary: true, button: 0, buttons: 1 };
  const finger = (id: number, isPrimary: boolean): Pointer => ({
    pointerType: "touch",
    pointerId: id,
    isPrimary,
    button: 0,
    buttons: 1,
  });
  const mouse = (button: number): Pointer => ({
    pointerType: "mouse",
    pointerId: 1,
    isPrimary: true,
    button,
    buttons: 1 << button,
  });

  function fire(
    canvas: HTMLCanvasElement,
    type: string,
    who: Pointer,
    drawingX: number,
    drawingY: number,
    pressure?: number,
  ): PointerEvent {
    const event = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      ...who,
      clientX: LEFT + (drawingX * SHOWN_WIDTH) / 800,
      clientY: TOP + (drawingY * SHOWN_WIDTH) / 800,
      ...(pressure === undefined ? {} : { pressure }),
    });
    canvas.dispatchEvent(event);
    return event;
  }

  /** The pen reports pressure 0 when it is lifted */
  function penStroke(canvas: HTMLCanvasElement, y: number, pressure: number): void {
    fire(canvas, "pointerdown", pen, 100, y, pressure);
    for (const x of [200, 300, 400, 500]) fire(canvas, "pointermove", pen, x, y, pressure);
    fire(canvas, "pointerup", pen, 520, y, 0);
  }

  /** The browser keeps the pressure as a 32-bit float: 0.2 arrives as 0.20000000298 */
  const seen = (pressure: number | null | undefined): number | null | undefined =>
    typeof pressure === "number" ? Math.round(pressure * 1000) / 1000 : pressure;

  const shapeCount = (drawing: Drawing): number => drawing.paths.length;

  describe("pen", () => {
    it("the pressure of a pen reaches the tool, and a mouse and a touch give none", () => {
      const { tool, presses } = recordTool();
      const { canvas } = setup({ tool });
      penStroke(canvas, 100, 0.2);
      penStroke(canvas, 300, 0.9);
      fire(canvas, "pointerdown", mouse(0), 100, 500);
      fire(canvas, "pointermove", mouse(0), 200, 500);
      fire(canvas, "pointerup", mouse(0), 300, 500);
      fire(canvas, "pointerdown", finger(1, true), 100, 550);
      fire(canvas, "pointermove", finger(1, true), 200, 550);
      fire(canvas, "pointerup", finger(1, true), 300, 550);

      expect(presses).toHaveLength(4);
      const [light, hard, withMouse, withFinger] = presses;
      expect(light?.first.pointerType).toBe("pen");
      expect(seen(light?.first.pressure)).toBe(0.2);
      expect(light?.moves.map((s) => seen(s.pressure))).toEqual([0.2, 0.2, 0.2, 0.2]);
      expect(hard?.first.pointerType).toBe("pen");
      expect(seen(hard?.first.pressure)).toBe(0.9);
      expect(hard?.moves.map((s) => seen(s.pressure))).toEqual([0.9, 0.9, 0.9, 0.9]);
      for (const press of [withMouse, withFinger]) {
        expect(press?.first.pressure).toBeNull();
        expect(press?.moves.length).toBeGreaterThan(0);
        for (const s of [...(press?.moves ?? []), press?.end]) expect(s?.pressure).toBeNull();
      }
      expect(withMouse?.first.pointerType).toBe("mouse");
      expect(withFinger?.first.pointerType).toBe("touch");
    });

    it("the pressure 0 that a pen reports when it is lifted arrives on the release sample as it is", () => {
      const { tool, presses } = recordTool();
      const { canvas } = setup({ tool });
      penStroke(canvas, 100, 0.5);
      const [press] = presses;
      expect(press?.end).toMatchObject({ x: 520, y: 100, pressure: 0 });
      expect(press?.moves.map((s) => seen(s.pressure))).toEqual([0.5, 0.5, 0.5, 0.5]);
    });

    it("every pressure of the stroke reaches the tool, in the order of the events", () => {
      const { tool, presses } = recordTool();
      const { canvas } = setup({ tool });
      fire(canvas, "pointerdown", pen, 100, 100, 0.2);
      fire(canvas, "pointermove", pen, 200, 100, 0.4);
      fire(canvas, "pointermove", pen, 300, 100, 0.6);
      fire(canvas, "pointermove", pen, 400, 100, 0.8);
      fire(canvas, "pointerup", pen, 420, 100, 0);
      const [press] = presses;
      expect(seen(press?.first.pressure)).toBe(0.2);
      expect(press?.moves.map((s) => [s.x, seen(s.pressure)])).toEqual([
        [200, 0.4],
        [300, 0.6],
        [400, 0.8],
      ]);
      expect(press?.end).toMatchObject({ x: 420, pressure: 0 });
    });

    it("what the tool wrote for a pen and for a mouse is saved as it is, one shape each", () => {
      const { canvas, drawing } = setup();
      penStroke(canvas, 100, 0.5);
      fire(canvas, "pointerdown", mouse(0), 100, 300);
      fire(canvas, "pointermove", mouse(0), 200, 300);
      fire(canvas, "pointerup", mouse(0), 300, 300);
      const data = JSON.parse(JSON.stringify(drawing)) as {
        shapes: Record<string, { type: string; points?: number[] }>;
      };
      const lines = Object.values(data.shapes);
      expect(lines).toHaveLength(2);
      expect(data).toEqual(JSON.parse(JSON.stringify(drawing.toJSON())));
      for (const line of lines) {
        expect(line.type).toBe("stroke");
        expect(line.points?.length).toBeGreaterThanOrEqual(4);
      }
      expect(lines[0]?.points?.slice(0, 2)).toEqual([100, 100]);
      expect(lines[1]?.points?.slice(0, 2)).toEqual([100, 300]);
      expect(lines[1]?.points?.slice(-2)).toEqual([300, 300]);
    });

    it("a pen stroke is one undo step, and the line goes away with it", () => {
      const { canvas, drawing } = setup();
      penStroke(canvas, 100, 0.5);
      expect(shapeCount(drawing)).toBe(1);
      drawing.undo();
      expect(shapeCount(drawing)).toBe(0);
      expect(drawing.canUndo).toBe(false);
    });
  });

  describe("touch", () => {
    it("a second finger put down while the first draws does not start another line", () => {
      const { canvas, drawing } = setup();
      // An error in a listener does not reach the test, only `window`
      const errors: unknown[] = [];
      const onError = (e: ErrorEvent): void => {
        e.preventDefault();
        errors.push(e.error);
      };
      window.addEventListener("error", onError);
      cleanup.push(() => window.removeEventListener("error", onError));

      fire(canvas, "pointerdown", finger(1, true), 100, 100);
      fire(canvas, "pointermove", finger(1, true), 200, 100);
      fire(canvas, "pointerdown", finger(2, false), 100, 500);
      fire(canvas, "pointermove", finger(2, false), 200, 500);
      fire(canvas, "pointermove", finger(1, true), 300, 100);
      fire(canvas, "pointerup", finger(2, false), 200, 500);
      expect(drawing.active).toBe(true);
      fire(canvas, "pointerup", finger(1, true), 300, 100);

      expect(errors).toEqual([]);
      expect(shapeCount(drawing)).toBe(1);
      expect(drawing.active).toBe(false);
      expect(drawing.toSVG()).not.toMatch(/\b500\b/);
      drawing.undo();
      expect(shapeCount(drawing)).toBe(0);
      expect(drawing.canUndo).toBe(false);
    });

    it("a second finger alone (not the primary pointer) draws nothing", () => {
      const { canvas, drawing } = setup();
      fire(canvas, "pointerdown", finger(2, false), 100, 100);
      fire(canvas, "pointerup", finger(2, false), 100, 100);
      expect(shapeCount(drawing)).toBe(0);
      expect(drawing.canUndo).toBe(false);
    });

    it("pointercancel (the system took the gesture) leaves no line and no undo step", () => {
      const { canvas, drawing } = setup();
      const changes = vi.fn();
      drawing.addEventListener("change", changes);
      fire(canvas, "pointerdown", finger(1, true), 100, 100);
      fire(canvas, "pointermove", finger(1, true), 200, 150);
      fire(canvas, "pointermove", finger(1, true), 300, 100);
      expect(shapeCount(drawing)).toBe(0);
      fire(canvas, "pointercancel", finger(1, true), 300, 100);

      expect(drawing.active).toBe(false);
      expect(shapeCount(drawing)).toBe(0);
      expect(drawing.canUndo).toBe(false);
      expect(drawing.toSVG()).not.toMatch(/<(path|polyline)/);

      const settled = changes.mock.calls.length;
      fire(canvas, "pointerup", finger(1, true), 300, 100);
      expect(shapeCount(drawing)).toBe(0);
      expect(changes).toHaveBeenCalledTimes(settled);
      fire(canvas, "pointerdown", finger(3, true), 100, 100);
      fire(canvas, "pointermove", finger(3, true), 200, 100);
      fire(canvas, "pointerup", finger(3, true), 200, 100);
      expect(shapeCount(drawing)).toBe(1);
    });
  });

  describe("mouse", () => {
    it("the right and the middle buttons do not draw, and the left button does", () => {
      const { canvas, drawing } = setup();
      for (const button of [2, 1]) {
        const down = fire(canvas, "pointerdown", mouse(button), 100, 100);
        fire(canvas, "pointermove", mouse(button), 200, 100);
        fire(canvas, "pointerup", mouse(button), 200, 100);
        expect(down.defaultPrevented).toBe(false);
        expect(shapeCount(drawing)).toBe(0);
        expect(drawing.active).toBe(false);
      }
      expect(drawing.canUndo).toBe(false);

      fire(canvas, "pointerdown", mouse(0), 100, 100);
      fire(canvas, "pointermove", mouse(0), 200, 100);
      fire(canvas, "pointerup", mouse(0), 200, 100);
      expect(shapeCount(drawing)).toBe(1);
    });

    it("the line goes on when the pointer leaves the canvas and comes back", () => {
      const { canvas, drawing } = setup();
      // A real browser sends events to the captured element even outside it. A synthetic event
      // has no active pointer to capture, so check that the capture is asked for, and that the line goes on past the edge.
      const capture = vi.spyOn(canvas, "setPointerCapture");
      const who = mouse(0);
      fire(canvas, "pointerdown", who, 700, 300);
      expect(capture).toHaveBeenCalledWith(who.pointerId);
      fire(canvas, "pointermove", who, 790, 300);
      fire(canvas, "pointerleave", who, 900, 300);
      fire(canvas, "pointermove", who, 900, -100);
      expect(drawing.active).toBe(true);
      fire(canvas, "pointermove", who, 600, 200);
      fire(canvas, "pointerup", who, 500, 200);

      expect(shapeCount(drawing)).toBe(1);
      const [shape] = Object.values(
        (drawing.toJSON() as unknown as { shapes: Record<string, { points: number[] }> }).shapes,
      );
      const xs = (shape?.points ?? []).filter((_, i) => i % 2 === 0);
      expect(Math.max(...xs)).toBeGreaterThan(850);
      drawing.undo();
      expect(shapeCount(drawing)).toBe(0);
    });

    it("changing drawing.tool in the middle of a drag cancels it", () => {
      const { canvas, drawing } = setup();
      const changes = vi.fn();
      drawing.addEventListener("change", changes);
      fire(canvas, "pointerdown", mouse(0), 100, 100);
      fire(canvas, "pointermove", mouse(0), 200, 150);
      expect(drawing.active).toBe(true);

      drawing.tool = asTool(eraseTool(8));
      expect(drawing.active).toBe(false);
      expect(shapeCount(drawing)).toBe(0);
      expect(drawing.canUndo).toBe(false);

      const settled = changes.mock.calls.length;
      fire(canvas, "pointermove", mouse(0), 300, 150);
      fire(canvas, "pointerup", mouse(0), 300, 150);
      expect(shapeCount(drawing)).toBe(0);
      expect(drawing.canUndo).toBe(false);
      expect(changes).toHaveBeenCalledTimes(settled);
    });
  });

  describe("destroy", () => {
    it("after destroy(), a press draws nothing, touch-action is put back, and no change event comes", () => {
      const { canvas, drawing } = setup({ touchAction: "pan-y" });
      expect(canvas.style.touchAction).toBe("none");
      const changes = vi.fn();
      drawing.addEventListener("change", changes);

      drawing.destroy();
      expect(canvas.style.touchAction).toBe("pan-y");

      const down = fire(canvas, "pointerdown", mouse(0), 100, 100);
      fire(canvas, "pointermove", mouse(0), 200, 100);
      fire(canvas, "pointerup", mouse(0), 200, 100);
      fire(canvas, "pointerdown", pen, 100, 300, 0.5);
      fire(canvas, "pointerup", pen, 200, 300, 0);
      expect(down.defaultPrevented).toBe(false);
      expect(shapeCount(drawing)).toBe(0);
      expect(drawing.canUndo).toBe(false);
      expect(changes).not.toHaveBeenCalled();
    });

    it("destroy() in the middle of a drag leaves no line, and the touch-action goes back to empty", () => {
      const { canvas, drawing } = setup();
      const changes = vi.fn();
      fire(canvas, "pointerdown", pen, 100, 100, 0.5);
      fire(canvas, "pointermove", pen, 200, 100, 0.5);
      drawing.addEventListener("change", changes);
      drawing.destroy();
      expect(canvas.style.touchAction).toBe("");
      const settled = changes.mock.calls.length;
      fire(canvas, "pointerup", pen, 200, 100, 0);
      drawing.undo();
      expect(shapeCount(drawing)).toBe(0);
      expect(drawing.canUndo).toBe(false);
      expect(changes).toHaveBeenCalledTimes(settled);
    });
  });
});

describe("the cost of a press", () => {
  type Store = Parameters<typeof attachDrawingToStore>[1];

  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0).reverse()) f();
  });

  /** Presses on a drawing of `count` shapes, asks about every shape like the list of `path2draw/ui` does, and counts how many times the scene's shapes were listed */
  function scansDuringPress(count: number, change: boolean): number {
    const inner = fakeStore([], { width: 800, height: 600 });
    let scans = 0;
    const wrapped = new WeakMap<Scene, Scene>();
    const store = {
      ...inner,
      apply: inner.apply.bind(inner),
      appendPoints: inner.appendPoints.bind(inner),
      undo: inner.undo.bind(inner),
      beginStep: inner.beginStep.bind(inner),
      onChange: inner.onChange.bind(inner),
      getScene(): Scene {
        const scene = inner.getScene();
        let counted = wrapped.get(scene);
        if (!counted) {
          const shapes = new Proxy(scene.shapes, {
            ownKeys(target) {
              scans++;
              return Reflect.ownKeys(target);
            },
          });
          counted = { ...scene, shapes };
          wrapped.set(scene, counted);
        }
        return counted;
      },
    };
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;left:20px;top:30px;width:400px;aspect-ratio:800/600";
    document.body.append(canvas);
    canvas.setPointerCapture = () => {};
    const drawing = attachDrawingToStore(
      canvas,
      store as unknown as Store,
      {
        width: 800,
        height: 600,
        tool: Object.assign(() => ({}), {}),
      } as never,
    );
    cleanup.push(() => {
      drawing.destroy();
      canvas.remove();
    });
    for (let i = 0; i < count; i++) drawing.add(`M${i} 0L${i} 10`, { strokeStyle: "#000" });
    const fire = (type: string) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          clientX: 120,
          clientY: 130,
        }),
      );
    const paths = drawing.paths;
    fire("pointerdown");
    expect(drawing.active).toBe(true);
    if (change) drawing.add("M0 0L5 5", { strokeStyle: "#000" });
    scans = 0;
    for (const path of paths) {
      drawing.get(path);
    }
    const during = scans;
    fire("pointerup");
    return during;
  }

  describe("pressing on a drawing with many shapes", () => {
    it("lists the shapes a fixed number of times, however many shapes are asked about", () => {
      expect(scansDuringPress(5, false)).toBe(scansDuringPress(200, false));
    });

    it("does so also after the drawing changed during the press", () => {
      expect(scansDuringPress(5, true)).toBe(scansDuringPress(200, true));
    });
  });
});

describe("the view: zoom and scroll", () => {
  type Tool = NonNullable<Drawing["tool"]>;
  const asTool = (tool: FakeTool): Tool => tool as unknown as Tool;

  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0).reverse()) f();
  });

  const LEFT = 20;
  const TOP = 30;
  const CSS_WIDTH = 400;
  const CSS_HEIGHT = 300;
  const DRAWING_WIDTH = 800;
  const DRAWING_HEIGHT = 600;
  const UNITS_PER_CSS_PX_AT_ZOOM_1 = DRAWING_WIDTH / CSS_WIDTH;
  const clientOf = (x: number, y: number) => ({
    clientX: LEFT + x / UNITS_PER_CSS_PX_AT_ZOOM_1,
    clientY: TOP + y / UNITS_PER_CSS_PX_AT_ZOOM_1,
  });

  interface SavedShape {
    points?: number[];
  }

  function setup(options: DrawOptions = {}) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = `position:fixed;left:${LEFT}px;top:${TOP}px;width:${CSS_WIDTH}px;height:${CSS_HEIGHT}px`;
    document.body.append(canvas);
    canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
    cleanup.push(() => canvas.remove());
    const drawing = draw(canvas, {
      width: DRAWING_WIDTH,
      height: DRAWING_HEIGHT,
      ...options,
    });
    cleanup.push(() => drawing.destroy());
    const events: string[] = [];
    for (const type of ["change", "zoom"]) {
      drawing.addEventListener(type, () => events.push(type));
    }
    const pointer = (
      type: string,
      at: { clientX: number; clientY: number },
      init: PointerEventInit = {},
    ): boolean =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          buttons: 1,
          ...at,
          ...init,
        }),
      );
    const wheel = (at: { clientX: number; clientY: number }, init: WheelEventInit): boolean =>
      canvas.dispatchEvent(
        new WheelEvent("wheel", { bubbles: true, cancelable: true, ...at, ...init }),
      );
    const pointAt = (at: { clientX: number; clientY: number }) => {
      const { x, y } = drawing.pointOf(new MouseEvent("pointermove", at));
      return { x, y };
    };
    const shapes = () =>
      (drawing.toJSON() as unknown as { shapes: Record<string, SavedShape> }).shapes;
    return { canvas, drawing, events, pointer, wheel, pointAt, shapes };
  }

  const near = (expected: { x: number; y: number }) => ({
    x: expect.closeTo(expected.x, 6),
    y: expect.closeTo(expected.y, 6),
  });

  describe("drawing.zoom", () => {
    it("is 1 by default, and a finite number out of 1 to maxZoom goes to the nearest end", () => {
      const { drawing } = setup();
      expect(drawing.zoom).toBe(1);
      expect(drawing.maxZoom).toBe(8);
      drawing.zoom = 3;
      expect(drawing.zoom).toBe(3);
      drawing.zoom = 20;
      expect(drawing.zoom).toBe(8);
      drawing.zoom = 0.5;
      expect(drawing.zoom).toBe(1);
    });

    it("throws TypeError for non-numbers and RangeError for non-finite numbers, and keeps the view", () => {
      const { drawing } = setup();
      drawing.zoom = 2;
      expect(() => {
        drawing.zoom = Number.NaN;
      }).toThrow(RangeError);
      expect(() => {
        drawing.zoom = Number.POSITIVE_INFINITY;
      }).toThrow(RangeError);
      expect(() => {
        drawing.zoom = Number.NEGATIVE_INFINITY;
      }).toThrow(RangeError);
      expect(() => {
        drawing.zoom = "3" as unknown as number;
      }).toThrow(TypeError);
      expect(() => drawing.zoomAt(2, Number.NaN, 0)).toThrow(RangeError);
      expect(() => drawing.zoomAt(Number.POSITIVE_INFINITY, 0, 0)).toThrow(RangeError);
      expect(() => drawing.panBy(Number.POSITIVE_INFINITY, 0)).toThrow(RangeError);
      expect(drawing.zoom).toBe(2);
    });

    it("setting it zooms around the middle of the view", () => {
      const { drawing, pointAt } = setup();
      drawing.zoom = 2;
      expect(pointAt(clientOf(400, 300))).toEqual(near({ x: 400, y: 300 }));
      expect(pointAt(clientOf(0, 0))).toEqual(near({ x: 200, y: 150 }));
    });

    it("zoomAt keeps the drawing point at the same place on the canvas", () => {
      const { drawing, pointAt } = setup();
      const at = clientOf(300, 200);
      drawing.zoomAt(4, 300, 200);
      expect(drawing.zoom).toBe(4);
      expect(pointAt(at)).toEqual(near({ x: 300, y: 200 }));
      drawing.zoomAt(2.5, 300, 200);
      expect(pointAt(at)).toEqual(near({ x: 300, y: 200 }));
    });

    it("the view never goes outside the drawing", () => {
      const { drawing, pointAt } = setup();
      drawing.zoomAt(2, 0, 0);
      expect(pointAt(clientOf(0, 0))).toEqual(near({ x: 0, y: 0 }));
      drawing.panBy(-1000, -1000);
      expect(pointAt(clientOf(0, 0))).toEqual(near({ x: 0, y: 0 }));
      drawing.panBy(10_000, 10_000);
      expect(pointAt(clientOf(800, 600))).toEqual(near({ x: 800, y: 600 }));
      drawing.zoom = 1;
      expect(pointAt(clientOf(0, 0))).toEqual(near({ x: 0, y: 0 }));
    });

    it("panBy scrolls by CSS pixels through the zoom", () => {
      const { drawing, pointAt } = setup();
      drawing.zoomAt(2, 0, 0);
      drawing.panBy(50, 20);
      expect(pointAt(clientOf(0, 0))).toEqual(near({ x: 50, y: 20 }));
    });

    it('fires "zoom" when the view changes, and no "change" and no undo step', () => {
      const { drawing, events } = setup();
      drawing.panBy(30, 30);
      drawing.zoom = 1;
      expect(events).toEqual([]);
      drawing.zoom = 2;
      drawing.panBy(30, 0);
      drawing.zoom = 2;
      expect(events).toEqual(["zoom", "zoom"]);
      expect(drawing.canUndo).toBe(false);
    });

    it("a line drawn zoomed in is where the pointer was in the drawing, as pointOf says", () => {
      const { drawing, pointer, pointAt, shapes } = setup({ tool: asTool(strokeTool()) });
      drawing.zoomAt(2, 400, 300);
      const from = { clientX: LEFT + 50, clientY: TOP + 50 };
      const to = { clientX: LEFT + 150, clientY: TOP + 50 };
      expect(pointAt(from)).toEqual(near({ x: 250, y: 200 }));
      pointer("pointerdown", from);
      pointer("pointermove", { clientX: LEFT + 100, clientY: TOP + 50 });
      pointer("pointerup", to);
      const [line] = Object.values(shapes());
      expect(line?.points?.slice(0, 2)).toEqual([250, 200]);
      expect(line?.points?.slice(-2)).toEqual([350, 200]);
    });

    it("does not change toJSON and toSVG", () => {
      const { drawing } = setup({ background: "#fff" });
      drawing.add("M100 100L700 500", { strokeStyle: "#e03131", lineWidth: 6 });
      const json = JSON.stringify(drawing);
      const svg = drawing.toSVG();
      drawing.zoomAt(3, 600, 400);
      drawing.panBy(40, -20);
      expect(JSON.stringify(drawing)).toBe(json);
      expect(drawing.toSVG()).toBe(svg);
    });

    it("afterDraw gets a context zoomed in drawing coordinates", () => {
      const seen: DOMMatrix[] = [];
      const { drawing, canvas } = setup({ afterDraw: (ctx) => seen.push(ctx.getTransform()) });
      drawing.redraw();
      const atOne = seen.at(-1) as DOMMatrix;
      drawing.zoomAt(2, 0, 0);
      drawing.redraw();
      expect(seen.at(-1)?.a).toBeCloseTo(atOne.a * 2);
      expect(atOne.a).toBeCloseTo(canvas.width / 800);
    });
  });

  describe("handles and frames keep their size on screen when zoomed", () => {
    function recordOverlay(canvas: HTMLCanvasElement) {
      const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
      const cssPx = (units: number) => (units * ctx.getTransform().a * CSS_WIDTH) / canvas.width;
      const frames: number[] = [];
      const handles: number[] = [];
      const strokeRect = ctx.strokeRect;
      ctx.strokeRect = function (...args) {
        frames.push(cssPx(this.lineWidth));
        return strokeRect.apply(this, args);
      };
      const arc = ctx.arc;
      ctx.arc = function (...args) {
        handles.push(cssPx(args[2]));
        return arc.apply(this, args);
      };
      return { frames, handles };
    }

    const overlay = (
      ctx: CanvasRenderingContext2D,
      _: unknown,
      env: { unitsPerPixel?(): number },
    ) => {
      const unit = env.unitsPerPixel?.() ?? 1;
      ctx.lineWidth = unit;
      ctx.strokeRect(100, 100, 200, 100);
      for (const [x, y] of [
        [100, 100],
        [300, 100],
        [300, 200],
        [100, 200],
      ] as const) {
        ctx.beginPath();
        ctx.arc(x, y, 4 * unit, 0, Math.PI * 2);
      }
    };
    const overlays: [string, () => Tool][] = [
      ["pickTool", () => asTool(pickTool({ overlay }))],
      ["recordTool", () => asTool(recordTool({ overlay }).tool)],
    ];

    it.each(overlays)(
      "a frame the overlay of %s sizes by unitsPerPixel is 1 CSS px wide at zoom 1 and 4",
      (_, make) => {
        const { drawing, canvas } = setup({ tool: make() });
        drawing.select(drawing.add("M100 100L300 100L300 200Z", { strokeStyle: "#000" }));
        const { frames } = recordOverlay(canvas);
        drawing.redraw();
        drawing.zoomAt(4, 200, 150);
        drawing.redraw();
        expect(frames).toEqual([expect.closeTo(1, 6), expect.closeTo(1, 6)]);
      },
    );

    it("the handles an overlay sizes by unitsPerPixel have the same radius on screen at zoom 1 and 4", () => {
      const { drawing, canvas } = setup({ tool: asTool(pickTool({ overlay })) });
      drawing.select(drawing.add("M100 100L300 100L300 200Z", { strokeStyle: "#000" }));
      const { handles } = recordOverlay(canvas);
      drawing.redraw();
      const atOne = [...handles];
      handles.length = 0;
      drawing.zoomAt(4, 200, 150);
      drawing.redraw();
      expect(atOne.length).toBeGreaterThan(0);
      expect(atOne[0]).toBeCloseTo(4, 6);
      expect(handles).toEqual(atOne.map((r) => expect.closeTo(r, 6)));
    });
  });

  describe("zoom gestures", () => {
    const gestures = (max?: number) => {
      const calls: unknown[][] = [];
      let destroyed = 0;
      const attach = Object.assign(
        (...args: unknown[]) => {
          calls.push(args);
          return {
            ownsPress: () => false,
            destroy: () => {
              destroyed++;
            },
          };
        },
        max === undefined ? {} : { max },
      );
      return {
        attach: attach as unknown as DrawOptions["zoom"],
        calls,
        destroyed: () => destroyed,
      };
    };

    it("goes up to max, and integrates maxZoom with the max the gestures carry", () => {
      const { drawing } = setup({ zoom: gestures(3).attach });
      expect(drawing.maxZoom).toBe(8);
      drawing.zoom = 20;
      expect(drawing.zoom).toBe(8);

      const high = setup({ zoom: gestures(16).attach });
      expect(high.drawing.maxZoom).toBe(16);
      high.drawing.zoom = 40;
      expect(high.drawing.zoom).toBe(16);

      const explicit = setup({ maxZoom: 12, zoom: gestures().attach });
      expect(explicit.drawing.maxZoom).toBe(12);
      explicit.drawing.zoom = 40;
      expect(explicit.drawing.zoom).toBe(12);
    });

    it("without them, Ctrl + wheel is left to the page", () => {
      const { drawing, wheel } = setup();
      expect(wheel(clientOf(400, 300), { deltaY: -100, ctrlKey: true })).toBe(true);
      expect(drawing.zoom).toBe(1);
    });

    it("gives them the canvas, the drawing and whether it is scrollable, and destroys them with the drawing", () => {
      const { attach, calls, destroyed } = gestures();
      const { tool, presses } = recordTool();
      const { drawing, canvas, pointer } = setup({ zoom: attach, tool: asTool(tool) });
      expect(calls).toHaveLength(1);
      const [gotCanvas, gotDrawing, cancelDrag, env, scrollable] = calls[0] as [
        HTMLCanvasElement,
        Drawing,
        () => void,
        { setDraft: unknown; unitsPerPixel(): number },
        () => boolean,
      ];
      expect(gotCanvas).toBe(canvas);
      expect(gotDrawing).toBe(drawing);
      pointer("pointerdown", clientOf(100, 100));
      expect(drawing.active).toBe(true);
      cancelDrag();
      expect(drawing.active).toBe(false);
      expect(presses[0]?.cancelled).toBe(true);
      expect(env.unitsPerPixel()).toBeCloseTo(2);
      expect(scrollable()).toBe(false);
      drawing.zoom = 2;
      expect(scrollable()).toBe(true);
      expect(env.unitsPerPixel()).toBeCloseTo(1);
      drawing.destroy();
      expect(destroyed()).toBe(1);
    });
  });
});

describe("fit", () => {
  type Tool = NonNullable<Drawing["tool"]>;
  const asTool = (tool: FakeTool): Tool => tool as unknown as Tool;

  function wheelGestures(): NonNullable<DrawOptions["zoom"]> {
    const make = (
      canvas: HTMLCanvasElement,
      drawing: Drawing,
      _cancelDrag: unknown,
      _env: unknown,
      scrollable: () => boolean,
    ) => {
      const onWheel = (event: WheelEvent): void => {
        if (!scrollable()) return;
        event.preventDefault();
        drawing.panBy(0, event.deltaY);
      };
      canvas.addEventListener("wheel", onWheel, { passive: false });
      return {
        ownsPress: () => false,
        destroy: () => canvas.removeEventListener("wheel", onWheel),
      };
    };
    return Object.assign(make, { max: 8 }) as unknown as NonNullable<DrawOptions["zoom"]>;
  }

  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0).reverse()) f();
  });

  const LEFT = 20;
  const TOP = 30;
  const CSS_WIDTH = 640;
  const CSS_HEIGHT = 400;
  const TALL = { width: 1280, height: 5000 };
  const UNITS_PER_CSS_PX = TALL.width / CSS_WIDTH;
  const SHOWN_HEIGHT = CSS_HEIGHT * UNITS_PER_CSS_PX;

  const at = (x: number, y: number) => ({ clientX: LEFT + x, clientY: TOP + y });

  function setup(options: DrawOptions = {}, { width = CSS_WIDTH, height = CSS_HEIGHT } = {}) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = `position:fixed;left:${LEFT}px;top:${TOP}px;width:${width}px;height:${height}px`;
    document.body.append(canvas);
    cleanup.push(() => canvas.remove());
    const drawing = draw(canvas, { ...TALL, fit: "width", ...options });
    cleanup.push(() => drawing.destroy());
    const events: string[] = [];
    for (const type of ["change", "zoom"]) {
      drawing.addEventListener(type, () => events.push(type));
    }
    const pointAt = (client: { clientX: number; clientY: number }) => {
      const { x, y } = drawing.pointOf(new MouseEvent("pointermove", client));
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
    return { canvas, drawing, events, pointAt, top, pointer };
  }

  const near = (x: number, y: number) => ({ x: expect.closeTo(x, 6), y: expect.closeTo(y, 6) });

  describe('fit: "width"', () => {
    it("shows the width of the drawing across the canvas, at the same scale down, with no warning", () => {
      const warn = vi.spyOn(console, "warn");
      cleanup.push(() => warn.mockRestore());
      const { drawing, pointAt } = setup();
      expect(drawing.fit).toBe("width");
      expect(pointAt(at(10, 10))).toEqual(near(20, 20));
      expect(pointAt(at(CSS_WIDTH, CSS_HEIGHT))).toEqual(near(TALL.width, SHOWN_HEIGHT));
      expect(warn).not.toHaveBeenCalled();
    });

    it("scrolls down with panBy, and stops at the bottom of the drawing", () => {
      const { drawing, pointAt, top, events } = setup();
      drawing.panBy(0, 300);
      expect(pointAt(at(10, 10))).toEqual(near(20, 620));
      expect(events).toEqual(["zoom"]);
      drawing.panBy(0, 100_000);
      expect(top()).toBeCloseTo(TALL.height - SHOWN_HEIGHT, 6);
      expect(pointAt(at(0, CSS_HEIGHT)).y).toBeCloseTo(TALL.height, 6);
      drawing.panBy(0, -100_000);
      expect(top()).toBe(0);
    });

    it("does not scroll sideways at zoom 1, and zooms in around the middle of the view", () => {
      const { drawing, pointAt } = setup();
      drawing.panBy(300, 0);
      expect(pointAt(at(0, 0))).toEqual(near(0, 0));
      drawing.panBy(0, 1000);
      const middle = pointAt(at(CSS_WIDTH / 2, CSS_HEIGHT / 2));
      drawing.zoom = 2;
      expect(pointAt(at(CSS_WIDTH / 2, CSS_HEIGHT / 2))).toEqual(near(middle.x, middle.y));
      expect(pointAt(at(10, 10)).x - pointAt(at(0, 0)).x).toBeCloseTo(10, 6);
      expect(pointAt(at(10, 10)).y - pointAt(at(0, 0)).y).toBeCloseTo(10, 6);
    });

    it("draws a stroke where the pointer is, after scrolling", () => {
      const { drawing, pointer } = setup({ tool: asTool(strokeTool()) });
      drawing.panBy(0, 1000);
      pointer("pointerdown", at(100, 100));
      pointer("pointermove", at(150, 120));
      pointer("pointerup", at(200, 140));
      const { shapes } = drawing.toJSON() as unknown as {
        shapes: Record<string, { points?: number[] }>;
      };
      const [line] = Object.values(shapes);
      const points = line?.points ?? [];
      expect(points.slice(0, 2)).toEqual([200, 2200]);
      expect(points.slice(-2)).toEqual([400, 2280]);
    });

    it("keeps a drawing shorter than the canvas at the top, and draws nothing below it", async () => {
      const { canvas } = setup({ width: 1280, height: 400, background: "#e03131" });
      await new Promise((r) => requestAnimationFrame(r));
      const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
      const k = canvas.width / CSS_WIDTH;
      const pixel = (x: number, y: number) => [
        ...ctx.getImageData(Math.floor(x * k), Math.floor(y * k), 1, 1).data,
      ];
      expect(pixel(10, 10)).toEqual([224, 49, 49, 255]);
      expect(pixel(10, 300)).toEqual([0, 0, 0, 0]);
    });

    it("the wheel scrolls the view at zoom 1 when the drawing is taller than the canvas", () => {
      const { canvas, top } = setup({ zoom: wheelGestures() });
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
      const { canvas } = setup({ width: 1280, height: 600, zoom: wheelGestures() });
      const wheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 120 });
      canvas.dispatchEvent(wheel);
      expect(wheel.defaultPrevented).toBe(false);
    });
  });

  describe("fit: { width }", () => {
    const size = { width: 400, height: 300 };
    const fit = { width: 1000 };

    it('matches "width" in coordinates and rendered pixels when given the drawing width', async () => {
      const take = async (fit: DrawOptions["fit"]) => {
        const { canvas, drawing, pointAt } = setup({ fit, background: "#fff" });
        drawing.panBy(0, 200);
        drawing.zoom = 2;
        const point = pointAt(at(100, 100));
        drawing.add(`M${point.x - 20} ${point.y}h40`, { strokeStyle: "#e03131", lineWidth: 6 });
        await new Promise((r) => requestAnimationFrame(r));
        const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
        const x = Math.floor((100 * canvas.width) / CSS_WIDTH);
        const y = Math.floor((100 * canvas.height) / CSS_HEIGHT);
        return { point, pixel: [...ctx.getImageData(x, y, 1, 1).data] };
      };
      const standard = await take("width");
      expect(standard.pixel).toEqual([224, 49, 49, 255]);
      expect(await take({ width: TALL.width })).toEqual(standard);
    });

    it("pans on both axes, clamps at the edges, and draws in scene coordinates", () => {
      const { drawing, pointAt, pointer, events } = setup(
        { width: 2000, height: 3000, fit, tool: asTool(strokeTool()) },
        size,
      );
      expect(drawing.fit).toEqual(fit);
      drawing.fit = { width: 1000 };
      expect(events).toEqual([]);
      expect(pointAt(at(0, 0))).toEqual(near(0, 0));
      expect(pointAt(at(400, 300))).toEqual(near(1000, 750));
      drawing.panBy(400, 300);
      expect(pointAt(at(0, 0))).toEqual(near(1000, 750));
      drawing.panBy(9999, 9999);
      expect(pointAt(at(0, 0))).toEqual(near(1000, 2250));
      const middle = pointAt(at(200, 150));
      drawing.zoom = 2;
      expect(pointAt(at(200, 150))).toEqual(near(middle.x, middle.y));
      drawing.zoom = 1;
      pointer("pointerdown", at(300, 200));
      pointer("pointermove", at(350, 220));
      pointer("pointerup", at(380, 240));
      const { shapes } = drawing.toJSON() as unknown as {
        shapes: Record<string, { points: number[] }>;
      };
      expect(Object.values(shapes)).toMatchObject([
        { points: [1750, 2750, 1875, 2800, 1950, 2850] },
      ]);
    });

    it("scrolls horizontally at zoom 1 with wheel deltaX and Shift + wheel", () => {
      const { canvas, pointAt } = setup(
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
      const { canvas, drawing, events, pointAt } = setup(
        { width: 500, height: 300, fit, background: "#e03131" },
        size,
      );
      drawing.panBy(400, 300);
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
      const { drawing } = setup({ fit });
      for (const width of [0, NaN, Infinity]) {
        expect(() => {
          drawing.fit = { width };
        }).toThrow(RangeError);
        expect(() => setup({ fit: { width } })).toThrow(RangeError);
      }
      for (const invalid of [{}, { width: "1000" }, "cover"]) {
        expect(() => setup({ fit: invalid as DrawOptions["fit"] })).toThrow(TypeError);
      }
      expect(drawing.fit).toEqual(fit);
    });
  });

  describe("drawing.fit", () => {
    it('is "contain" by default, as before', () => {
      const { drawing, pointAt } = setup({ fit: undefined, width: 1280, height: 800 });
      expect(drawing.fit).toBe("contain");
      expect(pointAt(at(10, 10))).toEqual(near(20, 20));
    });

    it("changes only the view: toJSON stays, undo works, and it fires one zoom event", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      cleanup.push(() => warn.mockRestore());
      const { drawing, events, top } = setup({ fit: "contain" });
      drawing.add("M100 100L700 4500", { strokeStyle: "#e03131", lineWidth: 6 });
      const json = JSON.stringify(drawing);
      events.length = 0;
      drawing.fit = "width";
      expect(events).toEqual(["zoom"]);
      drawing.fit = "width";
      expect(events).toEqual(["zoom"]);
      drawing.panBy(0, 100_000);
      expect(top()).toBeCloseTo(TALL.height - SHOWN_HEIGHT, 6);
      drawing.fit = "contain";
      expect(top()).toBe(0);
      expect(JSON.stringify(drawing)).toBe(json);
      expect(drawing.canUndo).toBe(true);
      drawing.undo();
      expect(drawing.paths).toHaveLength(0);
      expect(events.filter((e) => e === "change")).toEqual(["change"]);
    });

    it("throws TypeError for anything else, and keeps the fit", () => {
      const { drawing } = setup();
      expect(() => {
        drawing.fit = "cover" as "width";
      }).toThrow(TypeError);
      expect(drawing.fit).toBe("width");
      expect(() => setup({ fit: "height" as "width" })).toThrow(TypeError);
    });

    it("keeps the view inside the drawing when the canvas grows", async () => {
      const { canvas, drawing, top } = setup();
      drawing.panBy(0, 100_000);
      canvas.style.height = `${CSS_HEIGHT * 2}px`;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      expect(top()).toBeCloseTo(TALL.height - SHOWN_HEIGHT * 2, 6);
    });
  });
});

describe("the size of the canvas", () => {
  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0).reverse()) f();
    vi.restoreAllMocks();
  });

  const frames = async (n: number): Promise<void> => {
    for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(() => r(null)));
  };

  function pretendRatio(ratio: number): void {
    const before = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: ratio });
    cleanup.push(() => {
      if (before) Object.defineProperty(window, "devicePixelRatio", before);
      else Reflect.deleteProperty(window, "devicePixelRatio");
    });
  }

  function mount(html: string): HTMLCanvasElement {
    const holder = document.createElement("div");
    holder.innerHTML = html;
    document.body.append(holder);
    cleanup.push(() => holder.remove());
    return holder.querySelector("canvas") as HTMLCanvasElement;
  }

  function attach(canvas: HTMLCanvasElement, width = 800, height = 600): Drawing {
    const drawing = draw(canvas, { width, height });
    cleanup.push(() => drawing.destroy());
    return drawing;
  }

  const sizes = (canvas: HTMLCanvasElement) => ({
    bitmap: [canvas.width, canvas.height],
    shown: [canvas.clientWidth, canvas.clientHeight],
  });

  describe("a canvas without a CSS size", () => {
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

  describe("a canvas with a CSS size", () => {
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
});

describe("a canvas with a border and padding", () => {
  type Tool = NonNullable<Drawing["tool"]>;
  const asTool = (tool: FakeTool): Tool => tool as unknown as Tool;

  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0).reverse()) f();
    vi.restoreAllMocks();
  });

  const frames = async (n: number): Promise<void> => {
    for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(() => r(null)));
  };

  const LEFT = 20;
  const TOP = 30;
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
    const drawing = draw(canvas, {
      width: 800,
      height: 600,
      background: "#ffffff",
      tool: asTool(strokeTool({ strokeStyle: "#e00000", lineWidth: LINE_WIDTH })),
    });
    cleanup.push(() => {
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

  function strokePoints(drawing: Drawing): number[][] {
    const data = JSON.parse(JSON.stringify(drawing)) as {
      shapes: Record<string, { type: string; points?: number[] }>;
    };
    return Object.values(data.shapes).map((s) => s.points ?? []);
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
    describe(`a canvas with a border and padding (${boxSizing})`, () => {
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
          expect(p.x).toBeCloseTo(x, 0);
          expect(p.y).toBeCloseTo(y, 0);
          expect(Math.abs(p.x - x)).toBeLessThanOrEqual(0.5);
          expect(Math.abs(p.y - y)).toBeLessThanOrEqual(0.5);
        }
        expect(canvas.width).toBeGreaterThan(0);
      });

      it("a stroke starts at the point that was pressed, at each edge", async () => {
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
        const strokes = strokePoints(drawing);
        expect(strokes).toHaveLength(4);
        edges.forEach(({ x, y }, i) => {
          expect(strokes[i]?.[0]).toBeCloseTo(x, 0);
          expect(strokes[i]?.[1]).toBeCloseTo(y, 0);
          expect(Math.abs((strokes[i]?.[0] as number) - x)).toBeLessThanOrEqual(0.5);
          expect(Math.abs((strokes[i]?.[1] as number) - y)).toBeLessThanOrEqual(0.5);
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

  describe("the aspect ratio of a canvas with padding", () => {
    it("is judged on the content box: no warning when the content box matches the drawing", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      setup("content-box", 40);
      await frames(4);
      expect(warn).not.toHaveBeenCalled();
    });
  });
});

describe("beforeDraw", () => {
  type Store = Parameters<typeof attachDrawingToStore>[1];

  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const f of cleanup.splice(0).reverse()) f();
  });

  const CSS_WIDTH = 400;
  const WIDTH = 800;
  const HEIGHT = 600;

  function setup(options: DrawOptions = {}) {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = `position:fixed;left:20px;top:30px;width:${CSS_WIDTH}px;height:${(CSS_WIDTH * HEIGHT) / WIDTH}px`;
    document.body.append(canvas);
    cleanup.push(() => canvas.remove());
    const drawing = draw(canvas, { width: WIDTH, height: HEIGHT, ...options });
    cleanup.push(() => drawing.destroy());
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

  describe("beforeDraw", () => {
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

    it("attachDrawingToStore takes it too", () => {
      const canvas = document.createElement("canvas");
      canvas.style.cssText = "position:fixed;left:0;top:0;width:200px;height:150px";
      document.body.append(canvas);
      cleanup.push(() => canvas.remove());
      let calls = 0;
      const drawing = attachDrawingToStore(
        canvas,
        fakeStore([], { width: 400, height: 300 }) as unknown as Store,
        {
          beforeDraw: () => calls++,
        },
      );
      cleanup.push(() => drawing.destroy());
      drawing.redraw();
      expect(calls).toBeGreaterThan(0);
    });
  });
});
