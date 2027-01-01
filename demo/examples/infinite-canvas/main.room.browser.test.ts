import { draw, penTool } from "path2draw";
import { createRoom, type Room, type RoomMessage } from "path2draw/room";
import { describe, expect, it, onTestFinished } from "vitest";
import { frames, uncaptured } from "../../testing/page.ts";

type At = { clientX: number; clientY: number };

/** One member of a room on an infinite canvas, 400 × 300 CSS pixels at (left, 30). */
function member(id: string, left: number, send: (message: RoomMessage) => void) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:${left}px;top:30px;width:400px;height:300px`;
  document.body.append(canvas);
  uncaptured(canvas);
  const drawing = draw(canvas, {
    background: "#ffffff",
    tool: penTool({ strokeStyle: "#000000", lineWidth: 6 }),
  });
  const sent: RoomMessage[] = [];
  const room = createRoom(drawing, {
    id,
    name: id,
    send(message) {
      sent.push(message);
      send(message);
    },
  });
  onTestFinished(() => {
    room.destroy();
    drawing.destroy();
    canvas.remove();
  });
  const at = (x: number, y: number): At => ({ clientX: left + x, clientY: 30 + y });
  const pointer = (type: string, point: At, buttons = 1) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType: "mouse",
        button: 0,
        buttons: type === "pointerup" ? 0 : buttons,
        ...point,
      }),
    );
  return { canvas, drawing, room, sent, at, pointer };
}

describe("a room on an infinite canvas", () => {
  it("passes a cursor and a line far from the start, also at negative coordinates", async () => {
    const rooms: Record<string, Room> = {};
    const to = (id: string) => (message: RoomMessage) =>
      rooms[id]?.receive(JSON.parse(JSON.stringify(message)) as RoomMessage);
    const ann = member("ann", 20, to("bo"));
    const bo = member("bo", 440, to("ann"));
    rooms.ann = ann.room;
    rooms.bo = bo.room;

    ann.drawing.changeCanvas({ scrollBy: { x: -50_000, y: -20_000 } });
    ann.pointer("pointermove", ann.at(100, 50), 0);
    await frames();
    const cursors = ann.sent.flatMap((message) =>
      message.type === "move" && message.member.cursor ? [message.member.cursor] : [],
    );
    expect(cursors.at(-1)).toEqual({
      x: expect.closeTo(-49_900, 6),
      y: expect.closeTo(-19_950, 6),
    });

    ann.pointer("pointerdown", ann.at(100, 100));
    ann.pointer("pointermove", ann.at(200, 120));
    ann.pointer("pointerup", ann.at(300, 140));
    await frames();
    expect(bo.drawing.shapes).toHaveLength(1);
    expect(bo.drawing.shapes[0]?.d).toBe(ann.drawing.shapes[0]?.d);
    expect(bo.drawing.toSVG()).toBe(ann.drawing.toSVG());
    expect(bo.drawing.toSVG()).toMatch(/viewBox="-499\d\d/);
  });
});
// 時間を測るための一時的な行
