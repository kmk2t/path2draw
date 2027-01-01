import { afterEach, expect, it, vi } from "vitest";
import { canvasForSquares, square } from "../../testing/squares.ts";
// colocation-ignore: the room joins two real drawings of draw
import { draw } from "../pointer/attach.ts";
import type { RoomMessage } from "../publicInterface.ts";
import { stubFrames } from "./fake-drawing.ts";
import { createRoom } from "./room.ts";

afterEach(() => vi.unstubAllGlobals());

const SPIN = { type: "rotate", turns: 1, duration: 4, repeat: "loop" } as const;

function twoSides() {
  const canvases = [canvasForSquares(), canvasForSquares()] as const;
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });
  const [a, b] = [draw(canvases[0]), draw(canvases[1])];
  const sent: RoomMessage[] = [];
  createRoom(a, { id: "A", send: (message) => sent.push(message) });
  const roomOfB = createRoom(b, { id: "B", send: () => {} });
  const frame = stubFrames();
  const deliver = (onTheWay = (text: string) => text, isTaken = true) => {
    frame();
    for (const message of sent.splice(0)) {
      expect(roomOfB.receive(JSON.parse(onTheWay(JSON.stringify(message))))).toBe(isTaken);
    }
  };

  return { a, b, deliver };
}

it("the motion of a shape comes over, and is taken away on both sides", () => {
  const { a, b, deliver } = twoSides();
  a.update([{ ...square("s", 0), motion: SPIN }]);
  deliver();
  expect(b.getByIds(["s"])[0]?.motion).toEqual(SPIN);
  a.update([{ id: "s", motion: null }]);
  deliver();
  expect(b.getByIds(["s"])[0]).not.toHaveProperty("motion");
});

it("the motion of a group comes over to every shape of it, and is taken away on both sides", () => {
  const { a, b, deliver } = twoSides();
  a.update([square("s", 0, "g"), square("t", 40, "g")]);
  deliver();
  a.update([{ id: "g", motion: SPIN }]);
  deliver();
  expect(b.shapes).toEqual(a.shapes);
  expect(b.shapes.map((shape) => shape.groupMotions)).toEqual([{ g: SPIN }, { g: SPIN }]);
  a.update([{ id: "g", motion: null }]);
  deliver();
  expect(b.shapes).toEqual(a.shapes);
  for (const shape of b.shapes) expect(shape).not.toHaveProperty("groupMotions");
});

it("a morph comes over, but not one with bad path data", () => {
  const { a, b, deliver } = twoSides();
  const morph = { type: "morph", d: "M0 0L9 9", duration: 1 } as const;
  a.update([{ ...square("s", 0), motion: morph }]);
  deliver();
  expect(b.getByIds(["s"])[0]?.motion).toEqual(morph);

  a.update([{ id: "s", motion: { ...morph, d: "M0 0L20 20" } }]);
  deliver((text) => text.replaceAll("L20 20", "L20"), false);
  expect(b.getByIds(["s"])[0]?.motion).toEqual(morph);
});
