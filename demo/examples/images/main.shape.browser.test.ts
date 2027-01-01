import { type Drawing, draw, imageShape } from "path2draw";
import { describe, expect, it } from "vitest";
import { decoded, fileOf, paintedCanvas, solid, withOrientation } from "../../testing/pictures.ts";
import { setupDrawing } from "../../testing/ui.ts";

const setup = (): Drawing => setupDrawing((canvas, size) => draw(canvas, size)).drawing;

const GIF_ONE_RED_PIXEL = "R0lGODlhAQABAIAAAP8AAAAAACwAAAAAAQABAAACAkQBADs=";

describe("imageShape in a browser", () => {
  it("scales a picture of more than 2048 px down to 2048 px, as a JPEG when nothing in it is transparent, and places it as large as fits", async () => {
    const drawing = setup();
    const shape = await imageShape(await fileOf(solid("#e8590c", 4096, 3072)), drawing);
    const picture = await decoded(shape.image?.src ?? "");
    expect(shape.image?.src.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect([picture.width, picture.height]).toEqual([2048, 1536]);
    expect(shape).toMatchObject({ d: "M0 0H800V600H0Z", image: { width: 800, height: 600 } });
    expect(shape.transform).toBeUndefined();
    const lossy = picture.pixel(0.5, 0.5);
    for (const [i, wanted] of [232, 89, 12].entries()) {
      expect(Math.abs((lossy[i] ?? 0) - wanted)).toBeLessThan(10);
    }
    expect(lossy[3]).toBe(255);
  });

  it("keeps the transparency of a PNG, and does not enlarge a small picture's pixels", async () => {
    const drawing = setup();
    const canvas = paintedCanvas(200, 100, (ctx) => {
      ctx.fillStyle = "#1c7ed6";
      ctx.fillRect(100, 0, 100, 100);
    });
    const shape = await imageShape(await fileOf(canvas), drawing);
    const picture = await decoded(shape.image?.src ?? "");
    expect(shape.image?.src.startsWith("data:image/png;base64,")).toBe(true);
    expect([picture.width, picture.height]).toEqual([200, 100]);
    expect(picture.pixel(0.25, 0.5)[3]).toBe(0);
    expect(picture.pixel(0.75, 0.5)).toEqual([28, 126, 214, 255]);
    expect(shape).toMatchObject({
      d: "M0 0H800V400H0Z",
      transform: [1, 0, 0, 1, 0, 100],
    });
  });

  it("takes the first frame of a GIF", async () => {
    const bytes = Uint8Array.from(atob(GIF_ONE_RED_PIXEL), (c) => c.charCodeAt(0));
    const shape = await imageShape(new File([bytes], "dot.gif", { type: "image/gif" }), setup());
    const picture = await decoded(shape.image?.src ?? "");
    expect([picture.width, picture.height]).toEqual([1, 1]);
    expect(picture.pixel(0, 0)[0]).toBeGreaterThan(200);
    expect(shape).toMatchObject({ d: "M0 0H600V600H0Z", transform: [1, 0, 0, 1, 100, 0] });
  });

  it("turns an SVG file into pixels first", async () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="12"><rect width="12" height="12" fill="#0ca678"/></svg>';
    const shape = await imageShape(new File([svg], "mark.svg", { type: "image/svg+xml" }), setup());
    const picture = await decoded(shape.image?.src ?? "");
    expect(shape.image?.src.startsWith("data:image/png;base64,")).toBe(true);
    expect([picture.width, picture.height]).toEqual([2048, 1024]);
    expect(picture.pixel(0.25, 0.5)[3]).toBe(255);
    expect(picture.pixel(0.75, 0.5)[3]).toBe(0);
  });

  it("reads an SVG that has only a viewBox, and one whose file has no type", async () => {
    const viewBoxOnly =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 12"><rect width="12" height="12" fill="#0ca678"/></svg>';
    const sized = await imageShape(
      new File([viewBoxOnly], "icon.svg", { type: "image/svg+xml" }),
      setup(),
    );
    expect(sized.image?.src.startsWith("data:image/png;base64,")).toBe(true);
    const untyped = await imageShape(
      new Blob([viewBoxOnly.replace('viewBox="0 0 24 12"', 'width="24" height="12"')]),
      setup(),
    );
    const picture = await decoded(untyped.image?.src ?? "");
    expect([picture.width, picture.height]).toEqual([2048, 1024]);
  });

  it("stands a photo that carries a rotation in its EXIF upright", async () => {
    const jpeg = await fileOf(solid("#e8590c", 200, 100), "image/jpeg");
    const rotated = await withOrientation(jpeg, 6);
    const shape = await imageShape(rotated, setup());
    const picture = await decoded(shape.image?.src ?? "");
    expect([picture.width, picture.height]).toEqual([100, 200]);
  });

  it("takes a picture that is already loaded, in the middle of the part in view of an infinite canvas", async () => {
    const { drawing } = setupDrawing((canvas) => draw(canvas));
    const first = await imageShape(solid("#74c0fc", 300, 300), drawing);
    expect(first.image).toMatchObject({ width: 300, height: 300 });
    expect(first.transform).toEqual([1, 0, 0, 1, 50, 0]);

    drawing.changeCanvas({ scrollBy: { x: 1000, y: 700 } });
    const scrolled = await imageShape(solid("#74c0fc", 300, 300), drawing);
    expect(scrolled.transform).toEqual([1, 0, 0, 1, 1050, 700]);
  });

  it("rejects a file that is not a picture, and puts nothing in the drawing", async () => {
    const drawing = setup();
    await expect(
      imageShape(new File(["not a picture"], "notes.png", { type: "image/png" }), drawing),
    ).rejects.toThrow(/imageShape: .* cannot be decoded/);
    expect(drawing.shapes).toEqual([]);
  });
});
// 時間を測るための一時的な行
