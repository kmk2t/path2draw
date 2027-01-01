import { eraserTool, moveTool, penTool, type ShapeData } from "path2draw";
import { createRoom, type Room, type RoomMember, type RoomMessage } from "path2draw/room";
import { mountDrawingApp } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { DRAWING, frame } from "../../testing/app-layers-mount.ts";
import { isWhite, LINE_STYLE, type Rgb, type Xy } from "../../testing/eraser-board.ts";
import { fire, uncaptured } from "../../testing/page.ts";
import { frames, pair, peer, roomBoard } from "../../testing/room-board.ts";
import { later } from "../../testing/ui.ts";

const shape = (id: string, d: string, more: Partial<ShapeData> = {}): ShapeData => ({
  id,
  z: id,
  d,
  style: LINE_STYLE,
  ...more,
});
const A = shape("a", "M100 100L300 100");
const move = (member: RoomMember): RoomMessage => ({ type: "move", member });
const isGreen = ([r, g, b]: Rgb) => r < 90 && g > 120 && b < 110;

function live(syncThrottle: number | null = 0) {
  const pen = penTool({ lineWidth: 20, strokeStyle: "#2f9e44" });
  const { one, two } = pair(
    { tool: pen, syncThrottle: syncThrottle ?? undefined },
    { tool: pen, syncThrottle: syncThrottle ?? undefined },
  );
  const press = async (...points: Xy[]) => {
    const [first, ...rest] = points as [Xy, ...Xy[]];
    one.b.down(first);
    for (const at of rest) one.b.move(at);
    await frames();
  };
  return { one, two, press };
}

describe("what someone is drawing shows on the other copy while it is pressed", () => {
  it("shows a pen line as it grows, then one shape when the pen is lifted, and nothing of the press after", async () => {
    const { one, two, press } = live();
    await press([100, 100], [200, 100], [300, 100]);
    expect(isWhite(two.b.pixel(200, 100))).toBe(false);
    expect(isGreen(two.b.pixel(200, 107))).toBe(true);
    expect(two.b.drawing.shapes).toEqual([]);

    one.b.move([400, 100]);
    await frames();
    expect(isGreen(two.b.pixel(380, 107))).toBe(true);

    one.b.up([400, 100]);
    await frames();
    expect(two.b.drawing.shapes).toHaveLength(1);
    expect(two.b.drawing.toJSON()).toEqual(one.b.drawing.toJSON());
    one.b.drawing.undo();
    await frames();
    expect(two.b.drawing.shapes).toEqual([]);
    expect(isWhite(two.b.pixel(200, 100))).toBe(true);
    expect(isWhite(two.b.pixel(380, 100))).toBe(true);
  });

  it("takes the line away from the other copy when the press is cancelled", async () => {
    const { one, two, press } = live();
    await press([100, 100], [200, 100], [300, 100]);
    expect(isWhite(two.b.pixel(200, 100))).toBe(false);
    fire(one.b.canvas, "pointercancel", 300, 100);
    await frames();
    expect(isWhite(two.b.pixel(200, 100))).toBe(true);
    expect(two.b.drawing.shapes).toEqual([]);
    expect(one.b.drawing.shapes).toEqual([]);
  });

  it("shows a shape being moved where it goes, keeps it where it is from the eraser, and lets go of it after", async () => {
    const { one, two } = pair(
      { tool: moveTool(), syncThrottle: 0 },
      { tool: eraserTool(), syncThrottle: 0 },
    );
    one.b.drawing.update([A]);
    one.b.down([200, 100]);
    one.b.move([200, 150]);
    one.b.move([200, 200]);
    await frames();
    expect(isWhite(two.b.pixel(130, 200))).toBe(false);
    expect(isWhite(two.b.pixel(130, 150))).toBe(true);
    expect(isWhite(two.b.pixel(200, 100))).toBe(false);
    two.b.drag([150, 60], [250, 140]);
    expect(two.b.drawing.shapes.map((s) => s.id)).toEqual(["a"]);

    one.b.up([200, 200]);
    one.b.tap([600, 500]);
    await frames();
    expect(two.b.drawing.toJSON()).toEqual(one.b.drawing.toJSON());
    expect(isWhite(two.b.pixel(200, 100))).toBe(true);
    two.b.drag([150, 160], [250, 240]);
    expect(two.b.drawing.shapes).toEqual([]);
  });

  it("shows nothing while it is pressed in a room without syncThrottle", async () => {
    const { one, two, press } = live(null);
    await press([100, 100], [200, 100], [300, 100]);
    expect(isWhite(two.b.pixel(200, 100))).toBe(true);
    expect(one.moves().filter((message) => message.member.editing)).toEqual([]);
    one.b.up([300, 100]);
    await frames();
    expect(isGreen(two.b.pixel(200, 107))).toBe(true);
  });

  it("does not put it in shapes, toJSON, toSVG, toBlob or the undo history of the other copy", async () => {
    const { two, press } = live();
    const json = JSON.stringify(two.b.drawing.toJSON());
    const svg = two.b.drawing.toSVG();
    await press([100, 100], [200, 100], [300, 100]);
    expect(isGreen(two.b.pixel(200, 107))).toBe(true);
    expect(JSON.stringify(two.b.drawing.toJSON())).toBe(json);
    expect(two.b.drawing.shapes).toEqual([]);
    expect(two.b.drawing.toSVG()).toBe(svg);
    expect(two.b.drawing.canUndo).toBe(false);

    const bitmap = await createImageBitmap(await two.b.drawing.toBlob());
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    ctx.drawImage(bitmap, 0, 0);
    const [r = 0, g = 0, b = 0] = ctx.getImageData(
      Math.round(200 * (bitmap.width / 800)),
      Math.round(107 * (bitmap.height / 600)),
      1,
      1,
    ).data;
    expect(r > 240 && g > 240 && b > 240).toBe(true);
  });

  it("is sent from the drawing of the app too", async () => {
    const container = frame(1000, 640);
    const app = mountDrawingApp(container, DRAWING);
    later(() => app.destroy());
    const canvas = uncaptured(container.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!);
    const other = roomBoard("other", { tool: null });
    const appRoom: Room = createRoom(app.drawing, {
      id: "app",
      name: "App",
      syncThrottle: 0,
      send: (message) => other.room.receive(JSON.parse(JSON.stringify(message)) as RoomMessage),
    });
    later(() => appRoom.destroy());
    fire(canvas, "pointerdown", 100, 300);
    fire(canvas, "pointermove", 250, 300);
    fire(canvas, "pointermove", 400, 300);
    await frames();
    expect(isWhite(other.b.pixel(250, 300))).toBe(false);
    expect(other.b.drawing.shapes).toEqual([]);
    fire(canvas, "pointerup", 400, 300);
    await frames();
    expect(other.b.drawing.shapes).toHaveLength(1);
  });
});

describe("a shape someone is drawing looks as it will once it is in the drawing", () => {
  async function bothWays(...shapes: ShapeData[]) {
    const editing = roomBoard("editing", { tool: null });
    const drawn = roomBoard("drawn", { tool: null });
    editing.room.receive(
      move(peer("you", { editing: Object.fromEntries(shapes.map((s) => [s.id, s])) })),
    );
    drawn.b.drawing.update(shapes);
    drawn.room.receive(move(peer("you", { selected: shapes.map((s) => s.id) })));
    await frames();
    const one = editing.b.image().data;
    const two = drawn.b.image().data;
    let differ = 0;
    let painted = 0;
    for (let i = 0; i < one.length; i += 4) {
      const gap = Math.max(
        Math.abs((one[i] ?? 0) - (two[i] ?? 0)),
        Math.abs((one[i + 1] ?? 0) - (two[i + 1] ?? 0)),
        Math.abs((one[i + 2] ?? 0) - (two[i + 2] ?? 0)),
      );
      if (gap > 2) differ++;
      if ((one[i] ?? 0) < 230 || (one[i + 1] ?? 0) < 230) painted++;
    }
    expect(painted).toBeGreaterThan(500);
    expect(differ).toBe(0);
  }

  it("with the line width, the color, the caps, the joins and the dash of the shape", async () => {
    await bothWays(
      shape("line", "M100 100L400 140L300 320", {
        style: {
          strokeStyle: "#2f9e44",
          lineWidth: 18,
          lineCap: "square",
          lineJoin: "bevel",
          lineDash: [30, 12],
          lineDashOffset: 5,
        },
      }),
    );
  });

  it("with the fill, the fill rule and the alpha of the shape", async () => {
    await bothWays(
      shape("box", "M100 100H500V400H100ZM200 200H400V300H200Z", {
        style: {
          fillStyle: "rgba(25, 113, 194, 0.6)",
          fillRule: "evenodd",
          strokeStyle: "#e8590c",
          lineWidth: 6,
          globalAlpha: 0.8,
        },
      }),
    );
  });

  it("with the transform and the miter limit of the shape, and the order of z", async () => {
    await bothWays(
      shape("b-turned", "M0 0L80 40L0 80", {
        z: "b",
        style: { strokeStyle: "#862e9c", lineWidth: 10, lineJoin: "miter", miterLimit: 2 },
        transform: [1.5, 0.5, -0.5, 1.5, 400, 200],
      }),
      shape("a-under", "M300 150H600V350H300Z", {
        z: "a",
        style: { fillStyle: "#ffd43b" },
      }),
    );
  });
});
// 時間を測るための一時的な行
