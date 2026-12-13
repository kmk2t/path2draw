import { draw, eraserTool, moveTool, penTool } from "path2draw";
import { describe, expect, it } from "vitest";
import { $, drag, openPage } from "../../testing/page.ts";
import { connect } from "./connect.ts";
import html from "./index.html?raw";

function pair() {
  openPage(html);
  const size = { width: 800, height: 600, background: "#fff" };
  const a = draw($<HTMLCanvasElement>("#board"), size);
  const b = draw($<HTMLCanvasElement>("#copy"), size);
  connect(a, b);
  connect(b, a);
  return { a, b, onA: $<HTMLCanvasElement>("#board"), onB: $<HTMLCanvasElement>("#copy") };
}

describe("two drawings that pass the shapes of their changes to each other stay the same", () => {
  it("after the pen, both erasers, move, update, reorder, clear, undo and redo on either side", async () => {
    const { a, b, onA, onB } = pair();
    const same = () => expect(b.toJSON()).toEqual(a.toJSON());

    a.tool = penTool({ lineWidth: 6 });
    for (const y of [100, 200, 300]) {
      await drag(onA, [
        [100, y],
        [400, y + 20],
        [700, y],
      ]);
    }
    same();
    expect(a.paths.length).toBe(3);

    b.tool = eraserTool();
    await drag(onB, [
      [400, 100],
      [400, 140],
    ]);
    same();
    expect(a.paths.length).toBe(2);

    a.tool = eraserTool({ part: true, radius: 10 });
    await drag(onA, [
      [400, 180],
      [400, 260],
    ]);
    same();
    expect(b.paths.length).toBe(3);

    b.tool = moveTool();
    const beforeMove = a.toJSON();
    await drag(onB, [
      [150, 300],
      [200, 350],
      [250, 400],
    ]);
    same();
    expect(a.toJSON()).not.toEqual(beforeMove);

    a.update(a.paths[0] as Path2D, { style: { strokeStyle: "#c33" }, hidden: true });
    same();
    b.reorder(b.paths[0] as Path2D, 2);
    same();

    a.clear();
    same();
    expect(b.paths.length).toBe(0);
    a.undo();
    same();
    expect(b.paths.length).toBe(3);
    a.redo();
    same();
    a.undo();
    b.undo();
    same();
    b.redo();
    same();
    expect(a.paths.length).toBe(3);
  });
});
