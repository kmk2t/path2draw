import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeCanvas } from "../testing/canvas.ts";
import { asImage, inBox, picture, stubCanvasOfPictures } from "../testing/picture.ts";
import { draw } from "./index.ts";
import * as trace from "./trace.ts";

afterEach(() => vi.unstubAllGlobals());

describe("path2draw/trace", () => {
  it("exports traceImage, and no other value", () => {
    expect(Object.keys(trace)).toEqual(["traceImage"]);
  });
});

describe("the result in a drawing", () => {
  async function placed() {
    stubCanvasOfPictures();
    const [a, b] = [inBox(10, 10, 30, 30), inBox(50, 10, 70, 30)];
    const shapes = await trace.traceImage(
      asImage(picture(80, 40, (x, y) => (a(x, y) || b(x, y) ? 0 : 255))),
    );
    const drawing = draw(fakeCanvas(), { width: 800, height: 600 });
    return { drawing, ids: drawing.update(shapes) };
  }

  it("is added in one undo step", async () => {
    const { drawing, ids } = await placed();
    expect(ids).toHaveLength(2);
    drawing.undo();
    expect(drawing.shapes).toEqual([]);
  });

  it("is selected as a whole with the ids, and is one <g> in the SVG", async () => {
    const { drawing, ids } = await placed();
    drawing.select(ids);
    expect([...drawing.selection.ids].sort()).toEqual([...ids].sort());
    expect(drawing.toSVG().match(/<g[ >]/g)).toHaveLength(1);
  });

  it("is loose shapes after one ungroup", async () => {
    const { drawing, ids } = await placed();
    drawing.ungroup(ids);
    expect(drawing.shapes.map((shape) => shape.groups)).toEqual([undefined, undefined]);
  });
});
