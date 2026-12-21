import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
// colocation-ignore: the room joins two real drawings of draw
import { draw } from "../pointer/attach.ts";
import type { RoomMessage } from "../publicInterface.ts";
import { stubFrames } from "./fake-drawing.ts";
import { createRoom } from "./room.ts";

beforeEach(() => {
  vi.stubGlobal(
    "DOMPoint",
    class {
      readonly x: number;
      readonly y: number;
      constructor(x = 0, y = 0) {
        this.x = x;
        this.y = y;
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("a shape added by drawing.update without an id", () => {
  it("shows in the drawing of the other member, by the id update returned", () => {
    const mine = draw(fakeCanvas());
    const yours = draw(fakeCanvas());
    stubFrames();
    const sent: RoomMessage[] = [];
    const myRoom = createRoom(mine, { id: "me", send: (message) => sent.push(message) });
    const yourRoom = createRoom(yours, { id: "you", send: () => {} });
    const [id] = mine.update([{ d: "M0 0L10 10", style: { strokeStyle: "#123" } }]);
    for (const message of sent) expect(yourRoom.receive(message)).toBe(true);
    expect(yours.shapes.map((shape) => shape.id)).toEqual([id]);
    expect(yours.getByIds([id as string])[0]).toMatchObject({ d: "M0 0L10 10" });

    sent.length = 0;
    const ids = mine.update([{ id: "named", d: "M1 1L2 2" }, { d: "M3 3L4 4" }]);
    for (const message of sent) expect(yourRoom.receive(message)).toBe(true);
    expect(yours.shapes.map((shape) => shape.id).sort()).toEqual([id, ...ids].sort());
    myRoom.destroy();
    yourRoom.destroy();
    mine.destroy();
    yours.destroy();
  });
});
