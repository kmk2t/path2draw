import type { ShapeMotion } from "path2draw";
import { animate } from "path2draw/animate";
import { beforeEach, describe, expect, it } from "vitest";
import { press as pressKey } from "../../testing/app-layers-mount.ts";
import { $, frames, reduceMotion } from "../../testing/page.ts";
import { FILLED, IN_RECT, RECT, selectApp, type XY } from "../../testing/select-app.ts";
import { matrixOf, shapeOf } from "../../testing/shapes.ts";
import { eventually, laidOut } from "../../testing/wait.ts";

/** At its end almost all the time: it takes no time, and the next round is a second later */
const AWAY: ShapeMotion = { type: "move", x: 300, y: 0, duration: 0.001 };
const WHERE_IT_IS_SEEN: XY = [IN_RECT[0] + 300, IN_RECT[1]];
const SEEN = [204, 204, 204, 255];

type Options = Parameters<typeof selectApp>[1];

async function setup(options: Options = {}, motion = AWAY) {
  const parts = selectApp([{ id: "box", d: RECT, style: FILLED, motion }], { animate, ...options });
  const { root, canvas, drawing } = parts;
  await laidOut();
  await frames();
  const pixelAt = ([x, y]: XY) => {
    const scale = canvas.width / canvas.getBoundingClientRect().width;
    const at = canvas.getBoundingClientRect();
    const from = drawing.pointOf({ clientX: at.left, clientY: at.top });
    const to = drawing.pointOf({ clientX: at.left + 1, clientY: at.top + 1 });
    const pixels = canvas.getContext("2d") as CanvasRenderingContext2D;
    const [left, top] = [(x - from.x) / (to.x - from.x), (y - from.y) / (to.y - from.y)];
    return [...pixels.getImageData(left * scale, top * scale, 1, 1).data];
  };
  const isAt = (at: XY) => eventually(() => expect(pixelAt(at)).toEqual(SEEN));
  const button = $<HTMLButtonElement>(".p2d-play button", root);
  return { ...parts, isAt, button, name: () => button.getAttribute("aria-label") };
}

describe("the drawing while it is edited", () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it("moves from the start, and Stop puts everything at rest until Play", async () => {
    const { isAt, button, name } = await setup();
    await isAt(WHERE_IT_IS_SEEN);
    expect(name()).toBe("Stop");
    button.click();
    await isAt(IN_RECT);
    expect(name()).toBe("Play");
    button.click();
    await isAt(WHERE_IT_IS_SEEN);
  });

  it("selects a shape where it is seen, which stands still until it is not selected", async () => {
    const { drawing, press, isAt } = await setup();
    await isAt(WHERE_IT_IS_SEEN);
    press(IN_RECT);
    expect(drawing.selection.ids).toEqual([]);
    press(WHERE_IT_IS_SEEN);
    expect(drawing.selection.ids).toEqual(["box"]);
    await isAt(IN_RECT);
    drawing.select([]);
    await isAt(WHERE_IT_IS_SEEN);
  });

  it("goes into the points on two presses where the shape was seen", async () => {
    const { pressTwice, isAt, marks } = await setup();
    await isAt(WHERE_IT_IS_SEEN);
    pressTwice(WHERE_IT_IS_SEEN);
    await isAt(IN_RECT);
    expect(marks().dots).toBeGreaterThan(0);
  });

  it("drags a shape from where it is seen, by as far as the pointer goes", async () => {
    const { drawing, drag, isAt } = await setup();
    await isAt(WHERE_IT_IS_SEEN);
    drag(WHERE_IT_IS_SEEN, [WHERE_IT_IS_SEEN[0] + 20, WHERE_IT_IS_SEEN[1] + 50]);
    const { e, f } = matrixOf(shapeOf(drawing, "box"));
    expect([Math.round(e), Math.round(f)]).toEqual([20, 50]);
  });

  it("selects with a box what is seen in it", async () => {
    const { drawing, drag, isAt } = await setup();
    await isAt(WHERE_IT_IS_SEEN);
    drag([50, 50], [200, 250]);
    expect(drawing.selection.ids).toEqual([]);
    drag([650, 50], [550, 250]);
    expect(drawing.selection.ids).toEqual(["box"]);
  });

  it("draws while the others move, and erases what is seen", async () => {
    const { app, drawing, drag, press, isAt, name } = await setup();
    app.tool = "pen";
    drag([50, 400], [200, 450]);
    expect(drawing.shapes).toHaveLength(2);
    expect(name()).toBe("Stop");
    await isAt(WHERE_IT_IS_SEEN);
    app.tool = "eraser";
    press(IN_RECT);
    expect(shapeOf(drawing, "box")).toBeDefined();
    press(WHERE_IT_IS_SEEN);
    expect(shapeOf(drawing, "box")).toBeUndefined();
  });

  it("is at rest while the tool that erases a part is on", async () => {
    const { app, isAt } = await setup();
    await isAt(WHERE_IT_IS_SEEN);
    app.tool = "partEraser";
    await isAt(IN_RECT);
    app.tool = "pen";
    await isAt(WHERE_IT_IS_SEEN);
  });

  it("leaves Escape to the selection, and goes on", async () => {
    const { root, isAt, name } = await setup();
    pressKey(root, "Escape");
    expect(name()).toBe("Stop");
    await isAt(WHERE_IT_IS_SEEN);
  });

  it("is at rest while the page disables the app", async () => {
    const { app, isAt } = await setup();
    await isAt(WHERE_IT_IS_SEEN);
    app.disabled = true;
    await isAt(IN_RECT);
    app.disabled = false;
    await isAt(WHERE_IT_IS_SEEN);
  });

  it("does not move for a person who asked for less motion, until Play is pressed", async () => {
    reduceMotion();
    const { isAt, button, name } = await setup();
    await isAt(IN_RECT);
    expect(name()).toBe("Play");
    button.click();
    await isAt(WHERE_IT_IS_SEEN);
  });
});
// 時間を測るための一時的な行
