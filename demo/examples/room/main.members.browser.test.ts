import { moveTool, penTool, type ShapeData } from "path2draw";
import type { RoomMember, RoomMessage } from "path2draw/room";
import { describe, expect, it } from "vitest";
import {
  type Board,
  isBlack,
  isBlue,
  isRed,
  isWhite,
  LINE_STYLE,
  type Rgb,
} from "../../testing/eraser-board.ts";
import { BLUE, frames, pair, peer, RED, roomBoard } from "../../testing/room-board.ts";

const shape = (id: string, d: string): ShapeData => ({ id, z: id, d, style: LINE_STYLE });
const A = shape("a", "M100 100L300 100");
const B = shape("b", "M100 300L300 300");

const rounded = (cursor: RoomMember["cursor"]) =>
  cursor && { x: Math.round(cursor.x), y: Math.round(cursor.y) };
const move = (member: RoomMember): RoomMessage => ({ type: "move", member });

function count(
  b: Board,
  x: number,
  y: number,
  width: number,
  height: number,
  matches: (rgb: Rgb) => boolean,
) {
  const image = b.image();
  let n = 0;
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) if (matches(b.colorAt(image, x + i, y + j))) n++;
  }
  return n;
}
function run(b: Board, x: number, y: number, matches: (rgb: [number, number, number]) => boolean) {
  const image = b.image();
  let n = 0;
  while (matches(b.colorAt(image, x + n, y))) n++;
  return n;
}
const arrow = (b: Board, x: number, y: number) => b.pixel(x + 3, y + 8);
const tagInside = (b: Board, x: number, y: number) => b.pixel(x + 12, y + 25);

describe("what a room sends of where you are", () => {
  it("sends a join on join(), with where you are", () => {
    const { room, sent } = roomBoard("me", { name: "Ann", color: RED });
    room.join();
    expect(sent).toEqual([
      { type: "join", member: { id: "me", name: "Ann", color: RED, cursor: null, selected: [] } },
    ]);
  });

  it("sends one move for the pointer moving over the drawing, one a frame at most, and none for the same place", async () => {
    const { hover, cursors } = roomBoard("me");
    hover([100, 100]);
    hover([150, 120]);
    hover([200, 140]);
    expect(cursors()).toEqual([]);
    await frames();
    expect(cursors().map(rounded)).toEqual([{ x: 200, y: 140 }]);
    hover([200, 140]);
    await frames();
    expect(cursors()).toHaveLength(1);
    hover([100, 100]);
    hover([200, 140]);
    await frames();
    expect(cursors()).toHaveLength(1);
    hover([300, 200]);
    await frames();
    expect(cursors().map(rounded)).toEqual([
      { x: 200, y: 140 },
      { x: 300, y: 200 },
    ]);
  });

  it("sends a move with no cursor when the pointer goes off the drawing, or off the canvas, and not again", async () => {
    const { hover, cursors } = roomBoard("me");
    hover([100, 100]);
    await frames();
    hover([-10, 100]);
    await frames();
    hover([810, 100]);
    await frames();
    hover([100, 100]);
    await frames();
    hover(null);
    await frames();
    hover(null);
    await frames();
    expect(cursors().map(rounded)).toEqual([{ x: 100, y: 100 }, null, { x: 100, y: 100 }, null]);
  });

  it("sends a move when you select a shape, and when you let it go", async () => {
    const { b, sent } = roomBoard("me", { tool: moveTool() });
    b.drawing.update([A, B]);
    sent.length = 0;
    b.tap([200, 100]);
    await frames();
    b.tap([600, 500]);
    await frames();
    b.drawing.select(["a", "b"]);
    await frames();
    expect(sent.map((message) => message.type === "move" && message.member.selected)).toEqual([
      ["a"],
      [],
      ["a", "b"],
    ]);
  });

  it("carries where you are in an edit, and sends no move for the same values after it", async () => {
    const { b, hover, sent, moves } = roomBoard("me", { name: "Ann" });
    hover([100, 100]);
    b.drawing.update([A]);
    await frames();
    const [edit] = sent;
    expect(edit?.type === "edit" && rounded(edit.member?.cursor ?? null)).toEqual({
      x: 100,
      y: 100,
    });
    expect(moves()).toEqual([]);
  });

  it("sends a leave on destroy(), and nothing after it", async () => {
    const { room, hover, sent } = roomBoard("me");
    room.destroy();
    hover([100, 100]);
    await frames();
    expect(sent).toEqual([{ type: "leave", id: "me" }]);
  });
});

describe("what a room does with a member it hears of", () => {
  it("shows the cursor with the name, and an outline on the shapes the member has selected, on the canvas", async () => {
    const { b, room } = roomBoard("me");
    b.drawing.update([A]);
    expect(isBlack(b.pixel(200, 100))).toBe(true);
    const you = peer("you", { name: "Bo", cursor: { x: 500, y: 400 }, selected: ["a"] });
    expect(room.receive(move(you))).toBe(true);
    await frames();
    expect(isRed(b.pixel(200, 100))).toBe(true);
    expect(isRed(arrow(b, 500, 400))).toBe(true);
    expect(isRed(tagInside(b, 500, 400))).toBe(true);
    expect(isRed(b.pixel(103, 90))).toBe(true);
    expect(isWhite(b.pixel(600, 500))).toBe(true);
    expect(isWhite(b.pixel(700, 100))).toBe(true);
    const textPixels = count(b, 514, 418, 8, 14, ([r, g, bl]) => !(r > 180 && g < 90 && bl < 90));
    expect(textPixels).toBeGreaterThan(0);
  });

  it("keeps the cursor's name visible at the bottom right of a narrow canvas", async () => {
    const { b, room } = roomBoard("me", { shownWidth: 390 });
    room.receive(move(peer("you", { name: "Other member", cursor: { x: 790, y: 590 } })));
    await frames();
    expect(count(b, 580, 528, 200, 52, isRed)).toBeGreaterThan(100);
  });

  it("takes the member as the last message says, from an edit, a join and a move", async () => {
    const { b, room } = roomBoard("me");
    b.drawing.update([A, B]);
    room.receive({ type: "edit", member: peer("you", { selected: ["a"] }), shapes: {} });
    expect(isRed(b.pixel(200, 100))).toBe(true);
    room.receive({ type: "join", member: peer("you", { selected: ["b"] }) });
    expect(isBlack(b.pixel(200, 100))).toBe(true);
    expect(isRed(b.pixel(200, 300))).toBe(true);
    room.receive(move(peer("you", { cursor: { x: 300, y: 200 } })));
    expect(isBlack(b.pixel(200, 300))).toBe(true);
    expect(isRed(arrow(b, 300, 200))).toBe(true);
  });

  it("takes the member away on a leave, and a member of its own id is read over", async () => {
    const { b, room } = roomBoard("me");
    b.drawing.update([A]);
    room.receive(move(peer("you", { cursor: { x: 500, y: 400 }, selected: ["a"] })));
    room.receive(move(peer("me", { cursor: { x: 300, y: 200 }, selected: ["a"] })));
    expect(isRed(b.pixel(200, 100))).toBe(true);
    expect(isWhite(arrow(b, 300, 200))).toBe(true);
    expect(room.receive({ type: "leave", id: "you" })).toBe(true);
    expect(isBlack(b.pixel(200, 100))).toBe(true);
    expect(isWhite(arrow(b, 500, 400))).toBe(true);
  });

  it("does not take a member away by itself: only a leave, or join(), does", async () => {
    const { b, room } = roomBoard("me");
    b.drawing.update([A]);
    room.receive(move(peer("you", { selected: ["a"] })));
    await frames();
    expect(isRed(b.pixel(200, 100))).toBe(true);
    room.join();
    expect(isBlack(b.pixel(200, 100))).toBe(true);
  });

  it("shows 64 members: no cursor and no outline of a 65th", async () => {
    const { b, room } = roomBoard("me");
    b.drawing.update([A]);
    for (let i = 0; i < 64; i++) room.receive(move(peer(`peer${i}`)));
    const late = peer("late", { cursor: { x: 500, y: 400 }, selected: ["a"] });
    expect(room.receive(move(late))).toBe(true);
    await frames();
    expect(isBlack(b.pixel(200, 100))).toBe(true);
    expect(isWhite(arrow(b, 500, 400))).toBe(true);
    room.receive({ type: "leave", id: "peer0" });
    room.receive(move(late));
    await frames();
    expect(isRed(b.pixel(200, 100))).toBe(true);
    expect(isRed(arrow(b, 500, 400))).toBe(true);
  });

  it("answers a join with one move of its own", async () => {
    const { room, hover, sent } = roomBoard("me");
    hover([100, 100]);
    await frames();
    sent.length = 0;
    room.receive({ type: "join", member: peer("you") });
    expect(sent.map((message) => message.type)).toEqual(["move"]);
    const [answer] = sent;
    expect(answer?.type === "move" && rounded(answer.member.cursor)).toEqual({ x: 100, y: 100 });
    await frames();
    expect(sent).toHaveLength(1);
  });

  it("clears what it shows on destroy()", async () => {
    const { b, room } = roomBoard("me");
    b.drawing.update([A]);
    room.receive(move(peer("you", { cursor: { x: 500, y: 400 }, selected: ["a"] })));
    expect(isRed(b.pixel(200, 100))).toBe(true);
    room.destroy();
    expect(isBlack(b.pixel(200, 100))).toBe(true);
    expect(isWhite(arrow(b, 500, 400))).toBe(true);
  });

  it("keeps the size of the cursor and the tag at any zoom", async () => {
    const { b, room } = roomBoard("me");
    room.receive(move(peer("you", { name: "Bo Bo Bo", cursor: { x: 400, y: 300 } })));
    const red = ([r, g, bl]: [number, number, number]) => r > 180 && g < 60 && bl < 60;
    const width = () => run(b, 411, 300 + 16 + 2, red);
    const before = width();
    expect(before).toBeGreaterThan(30);
    b.drawing.changeCanvas({ zoom: 2 });
    expect(b.drawing.view.zoom).toBe(2);
    expect(width()).toBe(before);
    b.drawing.changeCanvas({ zoom: 4 });
    expect(width()).toBe(before);
  });

  it("draws a cursor at the edge of the drawing, and one beyond it throws nothing", async () => {
    const { b, room } = roomBoard("me");
    room.receive(move(peer("you", { name: "Bo", cursor: { x: 795, y: 300 } })));
    expect(isRed(arrow(b, 795, 300))).toBe(true);
    expect(() =>
      room.receive(move(peer("you", { name: "Bo", cursor: { x: 9000, y: -300 } }))),
    ).not.toThrow();
    expect(isWhite(b.pixel(400, 300))).toBe(true);
  });

  it("is not in shapes, toJSON, toSVG or toBlob", async () => {
    const { b, room } = roomBoard("me");
    b.drawing.update([A]);
    const json = JSON.stringify(b.drawing.toJSON());
    const shapes = JSON.stringify(b.drawing.shapes);
    const svg = b.drawing.toSVG();
    room.receive(move(peer("you", { name: "Bo", cursor: { x: 500, y: 400 }, selected: ["a"] })));
    await frames();
    expect(JSON.stringify(b.drawing.toJSON())).toBe(json);
    expect(JSON.stringify(b.drawing.shapes)).toBe(shapes);
    expect(b.drawing.toSVG()).toBe(svg);
    expect(b.drawing.toSVG()).not.toContain("e03131");

    const bitmap = await createImageBitmap(await b.drawing.toBlob());
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    ctx.drawImage(bitmap, 0, 0);
    const at = (x: number, y: number) => [
      ...ctx.getImageData(
        Math.round(x * (bitmap.width / 800)),
        Math.round(y * (bitmap.height / 600)),
        1,
        1,
      ).data,
    ];
    const [r = 0, g = 0, blue = 0] = at(200, 100);
    expect(r < 60 && g < 60 && blue < 60).toBe(true);
    const [wr = 0, wg = 0, wb = 0] = at(503, 408);
    expect(wr > 240 && wg > 240 && wb > 240).toBe(true);
  });
});

describe("a name and a color that came from the network", () => {
  it("cuts a name at 24 characters, and draws it as text", async () => {
    const { b, room } = roomBoard("me");
    const red = ([r, g, bl]: [number, number, number]) => r > 180 && g < 60 && bl < 60;
    const tagWidth = (name: string) => {
      room.receive(move(peer("you", { name, cursor: { x: 100, y: 300 } })));
      return run(b, 111, 300 + 16 + 2, red);
    };
    const cut = tagWidth("W".repeat(24));
    expect(cut).toBeGreaterThan(100);
    expect(tagWidth("W".repeat(500))).toBe(cut);
    expect(tagWidth("<b>x</b>")).toBeGreaterThan(20);
    expect(tagWidth("𠮷".repeat(30))).toBe(tagWidth("𠮷".repeat(24)));
  });

  it("draws the default color for a color that is not one, and does not throw", async () => {
    const { b, room } = roomBoard("me");
    for (const color of [
      "not a color",
      "",
      "var(--x)",
      "url(javascript:alert(1))",
      "red; background: blue",
      "transparent",
      "x".repeat(10_000),
    ]) {
      expect(() =>
        room.receive(
          move(peer("you", { color, name: "Bo", cursor: { x: 500, y: 400 }, selected: ["a"] })),
        ),
      ).not.toThrow();
      const [r, g, bl] = arrow(b, 500, 400);
      expect(r > 240 && g > 240 && bl > 240, JSON.stringify(color).slice(0, 30)).toBe(false);
    }
  });

  it("draws a name that is read on the color: white on a dark color, dark on a light one", async () => {
    const { b, room } = roomBoard("me");
    room.receive(move(peer("dark", { color: BLUE, name: "Bo", cursor: { x: 100, y: 100 } })));
    expect(isBlue(tagInside(b, 100, 100))).toBe(true);
    const light = ([r, g, bl]: Rgb) => r > 200 && g > 200 && bl > 200;
    expect(count(b, 112, 118, 24, 14, light)).toBeGreaterThan(0);
    room.receive(move(peer("light", { color: "#ffe066", name: "Bo", cursor: { x: 400, y: 100 } })));
    const darkInk = ([r, g, bl]: Rgb) => r < 90 && g < 90 && bl < 90;
    expect(count(b, 412, 118, 24, 14, darkInk)).toBeGreaterThan(0);
  });

  it("keeps a translucent cursor color from darkening the name tag over a black shape", () => {
    const { b, room } = roomBoard("me");
    b.drawing.update([{ id: "black", d: "M0 0H800V600H0Z", style: { fillStyle: "#000" } }]);
    room.receive(
      move(peer("you", { color: "rgb(0 0 255 / 25%)", name: "Bo", cursor: { x: 100, y: 100 } })),
    );
    const [red, green, blue] = tagInside(b, 100, 100);
    expect(Math.min(red, green, blue)).toBeGreaterThan(180);
  });
});

describe("two rooms joined by send and receive", () => {
  it("make the same drawing, and show each other's cursor and selection", async () => {
    const { one, two } = pair({ tool: penTool() }, { tool: moveTool() });
    one.room.join();
    two.room.join();
    one.b.drag([100, 100], [200, 100], [300, 100]);
    expect(two.b.drawing.toJSON()).toEqual(one.b.drawing.toJSON());
    const [id] = one.b.drawing.shapes.map((s) => s.id) as [string];

    one.hover([500, 400]);
    await frames();
    expect(isRed(arrow(two.b, 500, 400))).toBe(true);
    expect(isWhite(arrow(one.b, 500, 400))).toBe(true);

    two.hover([300, 200]);
    two.b.tap([200, 100]);
    await frames();
    expect(two.b.drawing.selection.ids).toEqual([id]);
    expect(isBlue(arrow(one.b, 300, 200))).toBe(true);
    expect(isBlue(one.b.pixel(200, 100))).toBe(true);
    expect(isBlack(two.b.pixel(200, 100)) || !isBlue(two.b.pixel(200, 100))).toBe(true);

    two.b.drawing.select([]);
    await frames();
    expect(isBlue(one.b.pixel(200, 100))).toBe(false);

    two.room.destroy();
    expect(isWhite(arrow(one.b, 300, 200))).toBe(true);
  });

  it("show the one who joins late to the ones who are there, with their answer", async () => {
    const { one, two } = pair();
    one.hover([500, 400]);
    await frames();
    two.room.join();
    expect(two.sent.map((message) => message.type)).toEqual(["join"]);
    expect(one.moves().length).toBeGreaterThan(1);
    expect(isRed(arrow(two.b, 500, 400))).toBe(true);
  });
});
// 時間を測るための一時的な行
