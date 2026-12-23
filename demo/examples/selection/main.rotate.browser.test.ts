import { type MoveToolOptions, moveTool, type ShapeData } from "path2draw";
import { describe, expect, it } from "vitest";
import { type Board, board, LINE_STYLE, type Xy } from "../../testing/eraser-board.ts";
import { key } from "../../testing/page.ts";
import { roomBoard, selects } from "../../testing/room-board.ts";

const FILLED = { ...LINE_STYLE, fillStyle: "#cccccc" };
const RECT: ShapeData = { id: "a", z: "a", d: "M100 100H300V200H100Z", style: FILLED };
const CENTER: Xy = [200, 150];
const HANDLE: Xy = [200, 69];
const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function open(shapes: ShapeData[], options?: MoveToolOptions, shownWidth?: number): Board {
  const b = board(moveTool(options), shownWidth ? { shownWidth } : {});
  b.drawing.update(shapes);
  b.drawing.select(shapes.map((shape) => shape.id));
  return b;
}

/** Where a point that is `distance` straight above `center` is after a turn by `degrees`. */
const at = ([x, y]: Xy, distance: number, degrees: number): Xy => {
  const angle = (degrees * Math.PI) / 180;
  return [x + distance * Math.sin(angle), y - distance * Math.cos(angle)];
};

/** A turn around a point, as the transform of a shape that had none. */
const turn = ([x, y]: Xy, degrees: number) => {
  const angle = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return [cos, sin, -sin, cos, x - cos * x + sin * y, y - sin * x - cos * y] as const;
};

function expectTurned(b: Board, id: string, center: Xy, degrees: number): void {
  const { transform = [] } = b.drawing.getByIds([id])[0] ?? {};
  expect(transform, `${id} is turned`).toHaveLength(6);
  turn(center, degrees).forEach((n, i) => {
    expect(transform[i], `${id}, number ${i}`).toBeCloseTo(n, 3);
  });
}
const transformOf = (b: Board, id = "a") => b.drawing.getByIds([id])[0]?.transform;

describe("the handle of moveTool that rotates", () => {
  it("turns a rectangle by 90 degrees around its center, as one undo step", () => {
    const b = open([RECT]);
    const before = b.changes();
    b.drag(HANDLE, at(CENTER, 81, 45), at(CENTER, 81, 90));
    expectTurned(b, "a", CENTER, 90);
    expect(b.drawing.shapes[0]?.d).toBe(RECT.d);
    expect(b.changes() - before).toBe(1);
    b.drawing.undo();
    expect(transformOf(b)).toBeUndefined();
    b.drawing.redo();
    expectTurned(b, "a", CENTER, 90);
  });

  it("is as far from the frame on the screen in a canvas shown at half its size", () => {
    const b = open([RECT], {}, 400);
    b.drag([200, 41], at(CENTER, 200, 90));
    expectTurned(b, "a", CENTER, 90);
  });

  it("stops at every 15 degrees with Shift, counted from upright", () => {
    const b = open([RECT]);
    b.drag({ shiftKey: true }, HANDLE, at(CENTER, 81, 40));
    expectTurned(b, "a", CENTER, 45);
    const odd = open([{ ...RECT, transform: turn(CENTER, 20) }]);
    odd.drag({ shiftKey: true }, at(CENTER, 81, 20), at(CENTER, 81, 58));
    expectTurned(odd, "a", CENTER, 60);
  });

  it("is over the leaning frame of a shape turned by 30 degrees, and goes on from there", () => {
    const turned = { ...RECT, transform: turn(CENTER, 30) };
    const b = open([turned]);
    b.drag(at(CENTER, 81, 30), at(CENTER, 81, 90));
    expectTurned(b, "a", CENTER, 90);
    const above = open([turned]);
    above.drag(HANDLE, at(CENTER, 81, 60));
    expect(transformOf(above)).toEqual(turned.transform);
  });

  it("turns two shapes by the same angle around the center of their box, and takes a new box", () => {
    const b = open([
      { ...RECT, d: "M100 300H200V400H100Z" },
      { ...RECT, id: "b", d: "M300 300H400V400H300Z" },
    ]);
    const center: Xy = [250, 350];
    b.drag([250, 269], at(center, 81, 45), at(center, 81, 90));
    for (const id of ["a", "b"]) expectTurned(b, id, center, 90);
    b.drag([250, 169], at(center, 181, 45));
    for (const id of ["a", "b"]) expectTurned(b, id, center, 135);
  });

  it.each<[string, (b: Board) => void]>([
    ["Escape", () => key({ key: "Escape" })],
    ["cancel()", (b) => b.drawing.cancel()],
  ])("puts the shapes back with %s during the drag, without an undo step", (_, cancel) => {
    const b = open([RECT, { ...RECT, id: "b" }]);
    const before = b.changes();
    b.down(HANDLE);
    b.move(at(CENTER, 81, 90));
    cancel(b);
    b.move(at(CENTER, 81, 120));
    b.up(at(CENTER, 81, 90));
    expect([transformOf(b), transformOf(b, "b")]).toEqual([undefined, undefined]);
    expect(b.changes()).toBe(before);
    b.drag(HANDLE, at(CENTER, 81, 90));
    expectTurned(b, "a", CENTER, 90);
    expect(key({ key: "Escape" }).defaultPrevented).toBe(false);
  });

  it.each([{ rotate: false }, { frame: false }] as const)("is not there with %o", (options) => {
    const b = open([RECT], options);
    b.drag(HANDLE, at(CENTER, 81, 90));
    expect(transformOf(b)).toBeUndefined();
  });

  it("is there without the corners, with resize: false", () => {
    const b = open([RECT], { resize: false });
    b.drag(HANDLE, at(CENTER, 81, 90));
    expectTurned(b, "a", CENTER, 90);
  });

  it("is grabbed from farther away with a finger than with the mouse", () => {
    const near: Xy = [200, 50];
    const mouse = open([RECT]);
    mouse.drag(near, at(CENTER, 100, 90));
    expect(transformOf(mouse)).toBeUndefined();
    const finger = open([RECT]);
    finger.drag({ pointerType: "touch" }, near, at(CENTER, 100, 90));
    expectTurned(finger, "a", CENTER, 90);
  });

  it.each<[string, Partial<ShapeData>]>([
    ["text", { text: { value: "Hello", size: 80, family: "sans-serif" } }],
    ["image", { image: { src: PIXEL, width: 200, height: 100 } }],
  ])("turns a shape of %s", (_, more) => {
    const b = open([{ ...RECT, style: { fillStyle: "#111111" }, ...more }]);
    b.drag([200, 72], at(CENTER, 78, 90));
    expectTurned(b, "a", CENTER, 90);
  });

  it("does not turn a shape that someone else has selected", () => {
    const { b, room } = roomBoard("me", { tool: moveTool() });
    b.drawing.update([RECT]);
    room.receive(selects("a"));
    b.drawing.select(["a"]);
    b.drag(HANDLE, at(CENTER, 81, 90));
    expect(transformOf(b)).toBeUndefined();
  });

  it("has a cursor of its own, which goes with the handle", () => {
    const b = open([RECT]);
    b.canvas.style.cursor = "crosshair";
    const over = (to: Xy) => {
      b.move(to, { buttons: 0 });
      return b.canvas.style.cursor;
    };
    expect(over(HANDLE)).toMatch(/^url\(.*grab$/);
    expect(over(CENTER)).toBe("crosshair");
    expect(over([100, 100])).toBe("crosshair");
    over(HANDLE);
    b.drawing.tool = null;
    expect(b.canvas.style.cursor).toBe("crosshair");
  });
});
