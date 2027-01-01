import {
  type Drawing,
  draw,
  eraserTool,
  imageShape,
  moveTool,
  type Tool,
  zoomGestures,
} from "path2draw";
import { describe, expect, it, vi } from "vitest";
import { around } from "../../testing/page.ts";
import { decoded, solid, solidSrc } from "../../testing/pictures.ts";
import { drag, later, setupDrawing } from "../../testing/ui.ts";
import { until } from "../../testing/wait.ts";

const RED = "#e03131";
const BLUE = "#1971c2";
const red = ([r, g, b]: readonly number[]) =>
  (r as number) > 180 && (g as number) < 90 && (b as number) < 90;
const blue = ([r, , b]: readonly number[]) => (b as number) - (r as number) > 80;
const white = ([r, g, b]: readonly number[]) => r === 255 && g === 255 && b === 255;
const looksLike =
  (canvas: HTMLCanvasElement, test: (pixel: readonly number[]) => boolean) =>
  (x: number, y: number) =>
    around(canvas, x, y).every(test);

const setup = (tool: Tool = moveTool(), zoom?: ReturnType<typeof zoomGestures>) =>
  setupDrawing((canvas, size) => draw(canvas, { ...size, tool, zoom }));

const placeImage = async (drawing: Drawing, canvas: HTMLCanvasElement, color = RED) => {
  const [id] = drawing.update([
    {
      d: "M0 0H200V200H0Z",
      style: {},
      image: { src: solidSrc(color, 50, 50), width: 200, height: 200 },
      transform: [1, 0, 0, 1, 100, 100],
    },
  ]);
  await until(() => looksLike(canvas, red)(200, 200) || looksLike(canvas, blue)(200, 200));
  return id as string;
};

const originOf = (drawing: Drawing, id: string) =>
  drawing.shapes.find((shape) => shape.id === id)?.transform as readonly number[];

describe("an image shape in a browser", () => {
  it("is drawn once decoded, a press on it selects it, a drag moves it, and one undo puts it back", async () => {
    const { canvas, drawing } = setup();
    const id = await placeImage(drawing, canvas);
    expect(looksLike(canvas, red)(200, 200)).toBe(true);
    expect(looksLike(canvas, white)(50, 50)).toBe(true);
    expect(looksLike(canvas, white)(350, 350)).toBe(true);

    drag(canvas, [
      [200, 200],
      [300, 260],
    ]);
    expect(drawing.selection.ids).toEqual([id]);
    const [a, b, c, d, e, f] = originOf(drawing, id);
    expect([a, b, c, d]).toEqual([1, 0, 0, 1]);
    expect(e).toBeCloseTo(200, 3);
    expect(f).toBeCloseTo(160, 3);
    await until(() => looksLike(canvas, white)(150, 150));
    expect(looksLike(canvas, red)(350, 300)).toBe(true);
    expect(looksLike(canvas, white)(150, 150)).toBe(true);

    drawing.undo();
    expect(originOf(drawing, id)).toEqual([1, 0, 0, 1, 100, 100]);
    drawing.redo();
    expect(originOf(drawing, id)[4]).toBeCloseTo(200, 3);
  });

  it("two fingers resize the selected image, as one undo step", async () => {
    const { canvas, drawing } = setup(moveTool(), zoomGestures());
    const id = await placeImage(drawing, canvas);
    drawing.select([id]);
    const touch = (pointerId: number, type: string, x: number, y: number) => {
      const rect = canvas.getBoundingClientRect();
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId,
          isPrimary: pointerId === 1,
          pointerType: "touch",
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          clientX: rect.left + x / 2,
          clientY: rect.top + y / 2,
        }),
      );
    };
    touch(1, "pointerdown", 180, 200);
    touch(2, "pointerdown", 220, 200);
    touch(1, "pointermove", 140, 200);
    touch(2, "pointermove", 260, 200);
    touch(1, "pointerup", 140, 200);
    touch(2, "pointerup", 260, 200);
    expect(originOf(drawing, id)[0]).toBeGreaterThan(1.5);
    expect(drawing.view.zoom).toBe(1);
    drawing.undo();
    expect(originOf(drawing, id)).toEqual([1, 0, 0, 1, 100, 100]);
  });

  it("is stacked with the other shapes: below a rectangle the rectangle covers it, above it the image does", async () => {
    const { canvas, drawing } = setup();
    const id = await placeImage(drawing, canvas);
    const [rect] = drawing.update([{ d: "M150 150H250V250H150Z", style: { fillStyle: BLUE } }]);
    await until(() => looksLike(canvas, blue)(200, 200));
    expect(looksLike(canvas, blue)(200, 200)).toBe(true);
    expect(looksLike(canvas, red)(120, 120)).toBe(true);

    drawing.update([{ id, z: { above: rect as string } }]);
    await until(() => looksLike(canvas, red)(200, 200));
    expect(looksLike(canvas, red)(200, 200)).toBe(true);
    drawing.update([{ id, z: { below: rect as string } }]);
    await until(() => looksLike(canvas, blue)(200, 200));
    expect(looksLike(canvas, blue)(200, 200)).toBe(true);
  });

  it("a hidden image is not drawn, hit or selected; a locked one is drawn but is not hit; showing and unlocking bring both back", async () => {
    const { canvas, drawing } = setup();
    const id = await placeImage(drawing, canvas);

    drawing.update([{ id, hidden: true }]);
    await until(() => looksLike(canvas, white)(200, 200));
    expect(looksLike(canvas, white)(200, 200)).toBe(true);
    drag(canvas, [[200, 200]]);
    expect(drawing.selection.ids).toEqual([]);

    drawing.update([{ id, hidden: false, locked: true }]);
    await until(() => looksLike(canvas, red)(200, 200));
    expect(looksLike(canvas, red)(200, 200)).toBe(true);
    drag(canvas, [[200, 200]]);
    expect(drawing.selection.ids).toEqual([]);

    drawing.update([{ id, locked: false }]);
    drag(canvas, [[200, 200]]);
    expect(drawing.selection.ids).toEqual([id]);
  });

  it("the eraser removes it whole when it touches any part of it, and undo brings it back", async () => {
    const { canvas, drawing } = setup(eraserTool());
    const id = await placeImage(drawing, canvas);
    drag(canvas, [
      [110, 110],
      [112, 112],
    ]);
    expect(drawing.shapes).toEqual([]);
    await until(() => looksLike(canvas, white)(200, 200));
    expect(looksLike(canvas, white)(200, 200)).toBe(true);
    drawing.undo();
    expect(drawing.shapes.map((shape) => shape.id)).toEqual([id]);
    await until(() => looksLike(canvas, red)(200, 200));
    expect(looksLike(canvas, red)(200, 200)).toBe(true);
  });

  it("toSVG and toBlob show it", async () => {
    const { canvas, drawing } = setup();
    await placeImage(drawing, canvas);
    const svg = drawing.toSVG();
    expect(svg).toMatch(/<image [^>]*href="data:image\/png;base64,/);
    const blob = await drawing.toBlob({ type: "image/png" });
    const bitmap = await createImageBitmap(blob);
    const sheet = solid("#fff", bitmap.width, bitmap.height);
    const ctx = sheet.getContext("2d") as CanvasRenderingContext2D;
    ctx.drawImage(bitmap, 0, 0);
    const pixelAt = (fx: number, fy: number) =>
      Array.from(
        ctx.getImageData(Math.floor(bitmap.width * fx), Math.floor(bitmap.height * fy), 1, 1).data,
      );
    expect(red(pixelAt(250 / 800, 250 / 600))).toBe(true);
    expect(white(pixelAt(0.05, 0.05))).toBe(true);
  });

  it("makes no network request when a drawing with an image is loaded, drawn or exported", async () => {
    const resources = () => performance.getEntriesByType("resource").length;
    const before = resources();
    const fetched = vi.spyOn(globalThis, "fetch");
    const opened = vi.spyOn(XMLHttpRequest.prototype, "open");
    const sent = vi.spyOn(navigator, "sendBeacon");
    const source = setup();
    await placeImage(source.drawing, source.canvas);
    const saved = JSON.parse(JSON.stringify(source.drawing));
    const target = setupDrawing((canvas, size) => draw(canvas, { ...size, data: saved }));
    await until(() => looksLike(target.canvas, red)(200, 200));
    expect(looksLike(target.canvas, red)(200, 200)).toBe(true);
    target.drawing.toSVG();
    await target.drawing.toBlob();
    expect(fetched).not.toHaveBeenCalled();
    expect(opened).not.toHaveBeenCalled();
    expect(sent).not.toHaveBeenCalled();
    expect(resources()).toBe(before);
  });

  it("imageShape then update puts a picture in as one undo step, selected after", async () => {
    const { canvas, drawing } = setup();
    const draft = await imageShape(solid(RED, 300, 150), drawing);
    const [id] = drawing.update([draft]);
    drawing.select([id as string]);
    await until(() => looksLike(canvas, red)(400, 300));
    expect(looksLike(canvas, red)(400, 300)).toBe(true);
    expect(drawing.canUndo).toBe(true);
    drawing.undo();
    expect(drawing.shapes).toEqual([]);
    expect(drawing.canUndo).toBe(false);
    expect((await decoded(draft.image?.src ?? "")).width).toBe(300);
    later(() => {});
  });
});
// 時間を測るための一時的な行
