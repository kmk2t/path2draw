import { afterEach, expect, it, vi } from "vitest";
import { canvasForSquares, square } from "../../testing/squares.ts";
// colocation-ignore: the room joins two real drawings of draw
import { draw } from "../pointer/attach.ts";
import type { RoomMessage } from "../publicInterface.ts";
import { stubFrames } from "./fake-drawing.ts";
import { createRoom } from "./room.ts";

afterEach(() => vi.unstubAllGlobals());

const SPIN = { type: "rotate", turns: 1, duration: 4, repeat: "loop" } as const;

it("the motion of a shape comes over, and is taken away on both sides", () => {
  const canvases = [canvasForSquares(), canvasForSquares()] as const;
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });
  const [a, b] = [draw(canvases[0]), draw(canvases[1])];
  const sent: RoomMessage[] = [];
  createRoom(a, { id: "A", send: (message) => sent.push(message) });
  const roomOfB = createRoom(b, { id: "B", send: () => {} });
  const frame = stubFrames();
  const deliver = () => {
    frame();
    for (const message of sent.splice(0)) {
      expect(roomOfB.receive(JSON.parse(JSON.stringify(message)))).toBe(true);
    }
  };

  a.update([{ ...square("s", 0), motion: SPIN }]);
  deliver();
  expect(b.getByIds(["s"])[0]?.motion).toEqual(SPIN);
  a.update([{ id: "s", motion: null }]);
  deliver();
  expect(b.getByIds(["s"])[0]).not.toHaveProperty("motion");
});
