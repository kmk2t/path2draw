import { describe, expect, it } from "vitest";
import { fakeStore, Z_FORMAT } from "../../testing/fake-store.ts";
import { sample as at, toolOn, toolParts } from "../../testing/tool.ts";
import { polylineTool } from "./polyline.ts";

let clock = 10_000;
const sample = (x: number, y: number, type = "mouse", time = clock) =>
  at(x, y, { pointerType: type, event: { timeStamp: time } });

function setup(
  options: Parameters<typeof polylineTool>[0] = {},
  unitsPerPixel?: number,
  fill?: () => string | null,
) {
  clock = 10_000;
  const store = fakeStore();
  const tool = polylineTool(options);
  const { drafts, press: pressAt } = toolOn(tool, store, {
    ...(unitsPerPixel === undefined ? {} : { unitsPerPixel: () => unitsPerPixel }),
    ...(fill ? { fill } : {}),
  });
  const press = (x: number, y: number, type = "mouse", time = clock) =>
    pressAt(sample(x, y, type, time));
  const click = (x: number, y: number, gap = 1000, type = "mouse") => {
    clock += gap;
    press(x, y, type, clock)?.end?.(sample(x, y, type, clock + 50));
    clock += 50;
  };
  const drag = (x0: number, y0: number, x1: number, y1: number, gap = 1000) => {
    clock += gap;
    const d = press(x0, y0, "mouse", clock);
    d?.move?.([sample(x1, y1, "mouse", clock + 20)]);
    d?.end?.(sample(x1, y1, "mouse", clock + 50));
    clock += 50;
  };
  const shapes = () => Object.values(store.getScene().shapes);
  const ds = () => shapes().map((s) => (s.type === "path" ? s.d : ""));
  return { store, drafts, tool, press, click, drag, shapes, ds };
}

describe("polylineTool", () => {
  it("the first line: press, move, release makes M L like lineTool, with the same style", () => {
    const { shapes, drag, store } = setup({ strokeStyle: "#112233", lineWidth: 4 });
    drag(10, 20, 40, 60);
    expect(shapes()).toHaveLength(1);
    expect(shapes()[0]).toMatchObject({
      type: "path",
      d: "M10 20L40 60",
      style: { strokeStyle: "#112233", lineWidth: 4, lineCap: "round", lineJoin: "round" },
    });
    expect(store.steps).toEqual([
      [
        {
          op: "put",
          shape: {
            type: "path",
            id: shapes()[0]?.id,
            z: expect.stringMatching(Z_FORMAT),
            d: "M10 20L40 60",
            style: { strokeStyle: "#112233", lineWidth: 4, lineCap: "round", lineJoin: "round" },
          },
        },
      ],
    ]);
  });

  it("a press that stays within minLength is a dot; going away and coming back writes nothing", () => {
    const { shapes, ds, press, drag, click } = setup();
    clock += 1000;
    const d = press(10, 10);
    d?.move?.([sample(40, 40)]);
    d?.move?.([sample(11, 11)]);
    d?.end?.(sample(11, 11));
    expect(shapes()).toHaveLength(0);
    drag(10, 10, 11, 11);
    expect(ds()).toEqual(["M10 10L10 10"]);
    click(60, 60);
    expect(ds()).toEqual(["M10 10L60 60"]);
  });

  it("a tap makes M x y L x y, and the next point replaces its second point", () => {
    const { ds, click, store } = setup();
    click(10, 10);
    expect(ds()).toEqual(["M10 10L10 10"]);
    click(50, 30);
    expect(ds()).toEqual(["M10 10L50 30"]);
    expect(store.undo()).toBeUndefined();
    expect(ds()).toEqual(["M10 10L10 10"]);
  });

  it("adds the released point, not the pressed one, and the draft runs from the last point", () => {
    const { ds, drag, click, drafts, press } = setup();
    drag(10, 10, 50, 10);
    click(50, 50);
    expect(ds()).toEqual(["M10 10L50 10L50 50"]);
    clock += 1000;
    const d = press(5, 90);
    d?.move?.([sample(80, 80)]);
    const draft = drafts.at(-1)?.[0];
    expect(draft).toMatchObject({ op: "put", shape: { d: "M10 10L50 10L50 50L80 80" } });
    d?.end?.(sample(80, 80));
    expect(ds()).toEqual(["M10 10L50 10L50 50L80 80"]);
    expect(drafts.at(-1)).toEqual([]);
  });

  it("keeps one shape: the id, z and style stay while points are added", () => {
    const { shapes, click, drag } = setup();
    drag(10, 10, 50, 10);
    const [a] = shapes();
    click(50, 50);
    click(20, 70);
    expect(shapes()).toHaveLength(1);
    expect(shapes()[0]).toMatchObject({ id: a?.id, z: a?.z, style: a?.style });
  });

  it("a point closer than minLength to the last one is not added", () => {
    const { ds, click, drag } = setup({ minLength: 5 });
    drag(10, 10, 50, 10);
    click(52, 11);
    expect(ds()).toEqual(["M10 10L50 10"]);
    click(50, 60);
    expect(ds()).toEqual(["M10 10L50 10L50 60"]);
  });

  it("a press at the last point within 350 ms of the last release ends the line", () => {
    const { ds, click, drag } = setup();
    drag(10, 10, 50, 10);
    click(50, 60);
    click(52, 62, 200);
    expect(ds()).toEqual(["M10 10L50 10L50 60"]);
    click(80, 80);
    expect(ds()).toEqual(["M10 10L50 10L50 60", "M80 80L80 80"]);
  });

  it("too slow, or far from the last point, is not a double", () => {
    const { ds, click, drag } = setup();
    drag(10, 10, 50, 10);
    click(50, 60);
    click(51, 61, 400);
    expect(ds()).toEqual(["M10 10L50 10L50 60"]);
    click(52, 80, 100);
    expect(ds()).toEqual(["M10 10L50 10L50 60L52 80"]);
  });

  it("the double takes its reach from unitsPerPixel and a finger (12 px, 24 px)", () => {
    const mouse = setup({}, 2);
    mouse.drag(10, 10, 50, 10);
    mouse.click(70, 10, 1000);
    mouse.click(70 + 20, 10, 100);
    expect(mouse.ds()).toEqual(["M10 10L50 10L70 10"]);
    const touch = setup();
    touch.drag(10, 10, 50, 10);
    touch.click(70, 10, 1000, "touch");
    touch.click(70 + 20, 10, 100, "touch");
    expect(touch.ds()).toEqual(["M10 10L50 10L70 10"]);
    const farMouse = setup();
    farMouse.drag(10, 10, 50, 10);
    farMouse.click(70, 10, 1000);
    farMouse.click(70 + 20, 10, 100);
    expect(farMouse.ds()).toEqual(["M10 10L50 10L70 10L90 10"]);
  });

  it("releasing near the first point of three or more points closes the line with Z", () => {
    const { ds, click, drag, shapes } = setup();
    drag(10, 10, 60, 10);
    click(60, 60);
    click(14, 13);
    expect(ds()).toEqual(["M10 10L60 10L60 60Z"]);
    click(30, 80);
    expect(shapes()).toHaveLength(2);
    expect(ds()[1]).toBe("M30 80L30 80");
  });

  it("a release near the first point of two points adds a point; the press point does not matter", () => {
    const { ds, click, drag } = setup();
    drag(10, 10, 60, 10);
    click(12, 12);
    expect(ds()).toEqual(["M10 10L60 10L12 12"]);
    drag(80, 80, 60, 60);
    expect(ds()).toEqual(["M10 10L60 10L12 12L60 60"]);
    drag(90, 90, 11, 11);
    expect(ds()).toEqual(["M10 10L60 10L12 12L60 60Z"]);
  });

  it("a finger closes within 24 px", () => {
    const mouse = setup();
    mouse.drag(10, 10, 60, 10);
    mouse.click(60, 60);
    mouse.click(30, 10);
    expect(mouse.ds()).toEqual(["M10 10L60 10L60 60L30 10"]);
    const touch = setup();
    touch.drag(10, 10, 60, 10);
    touch.click(60, 60);
    touch.click(30, 10, 1000, "touch");
    expect(touch.ds()).toEqual(["M10 10L60 10L60 60Z"]);
  });

  it("each point is one undo step; after undo the line goes on from the point before", () => {
    const { ds, click, drag, store, shapes } = setup();
    drag(10, 10, 50, 10);
    click(50, 50);
    click(20, 70);
    expect(ds()).toEqual(["M10 10L50 10L50 50L20 70"]);
    const id = shapes()[0]?.id;
    expect(store.steps).toEqual([
      [{ op: "put", shape: expect.objectContaining({ id, d: "M10 10L50 10" }) }],
      [{ op: "update", id, props: { d: "M10 10L50 10L50 50" } }],
      [{ op: "update", id, props: { d: "M10 10L50 10L50 50L20 70" } }],
    ]);
    store.undo();
    expect(ds()).toEqual(["M10 10L50 10L50 50"]);
    click(90, 90);
    expect(ds()).toEqual(["M10 10L50 10L50 50L90 90"]);
    store.undo();
    store.undo();
    store.undo();
    expect(ds()).toEqual([]);
    expect(store.steps).toEqual([]);
  });

  it("an undo of the whole line, then a press, starts a new line", () => {
    const { ds, click, drag, store } = setup();
    drag(10, 10, 50, 10);
    store.undo();
    click(70, 70);
    expect(ds()).toEqual(["M70 70L70 70"]);
  });

  it("finish() ends the line: the next press starts a new one", () => {
    const { ds, drag, tool } = setup();
    drag(10, 10, 50, 10);
    expect(toolParts(tool).finish?.()).toBe(true);
    expect(toolParts(tool).finish?.()).toBe(false);
    drag(20, 20, 70, 70);
    expect(ds()).toEqual(["M10 10L50 10", "M20 20L70 70"]);
  });

  it("finish() before any line does nothing, and says so", () => {
    const { ds, drag, tool } = setup();
    expect(toolParts(tool).finish?.()).toBe(false);
    drag(20, 20, 70, 70);
    expect(ds()).toEqual(["M20 20L70 70"]);
  });

  it("a transform on the line starts a new line", () => {
    const { ds, click, drag, store, shapes } = setup();
    drag(10, 10, 50, 10);
    const id = shapes()[0]?.id as string;
    store.apply({ op: "update", id, props: { transform: [1, 0, 0, 1, 5, 5] } });
    click(80, 80);
    expect(ds()).toEqual(["M10 10L50 10", "M80 80L80 80"]);
  });

  it("a path with anything but M and L (a curve, a relative move) starts a new line", () => {
    const { ds, click, drag, store, shapes } = setup();
    drag(10, 10, 50, 10);
    const id = shapes()[0]?.id as string;
    store.apply({ op: "update", id, props: { d: "M10 10C20 20 30 30 40 40" } });
    click(80, 80);
    expect(ds()).toEqual(["M10 10C20 20 30 30 40 40", "M80 80L80 80"]);
    store.apply({ op: "update", id, props: { d: "M10 10l5 5" } });
    click(90, 90);
    expect(ds()).toEqual(["M10 10l5 5", "M80 80L90 90"]);
  });

  it("a shape added in between is left alone; the line goes on in its own shape", () => {
    const { ds, click, drag, store } = setup();
    drag(10, 10, 50, 10);
    store.apply({
      op: "put",
      shape: {
        type: "path",
        id: "other",
        z: "V",
        d: "M0 0L5 5",
        style: { strokeStyle: "#000", lineWidth: 2, lineCap: "round", lineJoin: "round" },
      },
    });
    click(50, 60);
    expect(ds().sort()).toEqual(["M0 0L5 5", "M10 10L50 10L50 60"]);
  });

  it("a removed shape starts a new line", () => {
    const { ds, click, drag, store, shapes } = setup();
    drag(10, 10, 50, 10);
    store.apply({ op: "delete", id: shapes()[0]?.id as string });
    click(80, 80);
    expect(ds()).toEqual(["M80 80L80 80"]);
  });

  it("a new tool (the tool made again) starts a new line", () => {
    const first = setup();
    first.drag(10, 10, 50, 10);
    clock += 1000;
    const d = toolOn(polylineTool(), first.store).press(sample(70, 70));
    d?.end?.(sample(70, 70));
    expect(first.ds()).toEqual(["M10 10L50 10", "M70 70L70 70"]);
  });

  it("cancel clears the draft and writes nothing", () => {
    const { ds, drafts, press, store } = setup();
    clock += 1000;
    const d = press(10, 10);
    d?.move?.([sample(50, 50)]);
    d?.cancel?.();
    expect(drafts.at(-1)).toEqual([]);
    expect(ds()).toEqual([]);
    expect(store.steps).toEqual([]);
  });

  it("fills an open line with env.fill from its first piece, read when the line starts", () => {
    let fill: string | null = "#ff922b";
    const { ds, click, drag, shapes, drafts } = setup({}, undefined, () => fill);
    drag(10, 10, 60, 10);
    expect(shapes()[0]?.style.fillStyle).toBe("#ff922b");
    fill = "#1c7ed6";
    click(60, 60);
    expect(ds()).toEqual(["M10 10L60 10L60 60"]);
    expect(shapes()[0]?.style.fillStyle).toBe("#ff922b");
    expect(drafts.flat().every((p) => p.op !== "put" || p.shape.style.fillStyle)).toBe(true);
    click(12, 12);
    expect(ds()).toEqual(["M10 10L60 10L60 60Z"]);
    expect(shapes()[0]?.style.fillStyle).toBe("#ff922b");
  });

  it("leaves an open line unfilled when env.fill is null", () => {
    const { click, drag, shapes } = setup({}, undefined, () => null);
    drag(10, 10, 60, 10);
    click(60, 60);
    expect(shapes()[0]?.style).not.toHaveProperty("fillStyle");
  });

  it("adds env.fill when closing a line that was started without a fill, in one undo step", () => {
    let fill: string | null = null;
    const { ds, click, drag, shapes, store } = setup({}, undefined, () => fill);
    drag(10, 10, 60, 10);
    click(60, 60);
    expect(shapes()[0]?.style).not.toHaveProperty("fillStyle");

    fill = "#ff922b";
    click(12, 12);
    expect(ds()).toEqual(["M10 10L60 10L60 60Z"]);
    expect(shapes()[0]?.style.fillStyle).toBe("#ff922b");
    expect(store.steps.at(-1)).toEqual([
      {
        op: "update",
        id: shapes()[0]?.id,
        props: {
          d: "M10 10L60 10L60 60Z",
          style: expect.objectContaining({ fillStyle: "#ff922b" }),
        },
      },
    ]);

    store.undo();
    expect(ds()).toEqual(["M10 10L60 10L60 60"]);
    expect(shapes()[0]?.style).not.toHaveProperty("fillStyle");
  });

  it("does not add fillStyle when closing if env.fill is null", () => {
    const { ds, click, drag, shapes } = setup({}, undefined, () => null);
    drag(10, 10, 60, 10);
    click(60, 60);
    click(12, 12);
    expect(ds()).toEqual(["M10 10L60 10L60 60Z"]);
    expect(shapes()[0]?.style).not.toHaveProperty("fillStyle");
  });
});

describe("polylineTool: clicks and drags one after another, shown 2 units a pixel", () => {
  const STYLE = { strokeStyle: "#1d4ed8", lineWidth: 8 };
  const DOUBLE_MS = 100;
  const A = [100, 100] as const;
  const B = [400, 100] as const;
  const C = [400, 400] as const;
  const D = [100, 400] as const;
  const board = () => setup(STYLE, 2);

  it("clicks one after another make one path that grows, one undo step for each point", () => {
    const { ds, shapes, drag, click, store } = board();
    drag(...A, ...B);
    expect(ds()).toEqual(["M100 100L400 100"]);
    const [line] = shapes();
    click(...C);
    click(...D);
    expect(ds()).toEqual(["M100 100L400 100L400 400L100 400"]);
    expect(shapes()[0]).toMatchObject({
      id: line?.id,
      z: line?.z,
      style: { strokeStyle: "#1d4ed8", lineWidth: 8, lineCap: "round", lineJoin: "round" },
    });
    expect(store.steps).toHaveLength(3);
    store.undo();
    expect(ds()).toEqual(["M100 100L400 100L400 400"]);
    store.undo();
    store.undo();
    expect(shapes()).toHaveLength(0);
  });

  it("the first click is a dot, and the second click makes it a line", () => {
    const { ds, click } = board();
    click(...A);
    expect(ds()).toEqual(["M100 100L100 100"]);
    click(...C);
    expect(ds()).toEqual(["M100 100L400 400"]);
  });

  it("a double click at the last point ends the line, and the next click starts a new one", () => {
    const { ds, drag, click } = board();
    drag(...A, ...B);
    click(...C);
    click(...C, DOUBLE_MS);
    expect(ds()).toEqual(["M100 100L400 100L400 400"]);
    click(...D);
    expect(ds()).toEqual(["M100 100L400 100L400 400", "M100 400L100 400"]);
  });

  it("releasing near the first point of a line of 3 points or more closes it, and the next click starts a new line", () => {
    const { ds, drag, click } = board();
    drag(...A, ...B);
    click(...C);
    click(104, 108);
    expect(ds()).toEqual(["M100 100L400 100L400 400Z"]);
    click(...D);
    expect(ds()).toEqual(["M100 100L400 100L400 400Z", "M100 400L100 400"]);
  });

  it("a finger closes from 24 pixels, and a mouse does not from 20", () => {
    const withMouse = board();
    withMouse.drag(...A, ...B);
    withMouse.click(...C);
    withMouse.click(100, 140);
    expect(withMouse.ds()).toEqual(["M100 100L400 100L400 400L100 140"]);
    const withFinger = board();
    withFinger.click(...A, 1000, "touch");
    withFinger.click(...B, 1000, "touch");
    withFinger.click(...C, 1000, "touch");
    withFinger.click(100, 140, 1000, "touch");
    expect(withFinger.ds()).toEqual(["M100 100L400 100L400 400Z"]);
  });

  it("a double tap of a finger 24 pixels from the last point ends the line", () => {
    const { ds, click } = board();
    click(...A, 1000, "touch");
    click(...B, 1000, "touch");
    click(...C, 1000, "touch");
    click(400, 440, DOUBLE_MS, "touch");
    expect(ds()).toEqual(["M100 100L400 100L400 400"]);
  });

  it("finish() ends the line; the next click starts a new one", () => {
    const { ds, drag, click, tool } = board();
    drag(...A, ...B);
    toolParts(tool).finish?.();
    click(...C);
    expect(ds()).toEqual(["M100 100L400 100", "M400 400L400 400"]);
  });
});
