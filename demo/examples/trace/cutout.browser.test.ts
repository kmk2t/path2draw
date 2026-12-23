import type { ShapeDraft } from "path2draw";
import { traceImage } from "path2draw/trace";
import { describe, expect, it } from "vitest";
import { server } from "vitest/browser";
import { bestTraceMs, drawnOnce, type Picture, tracedOnce } from "../../testing/traced.ts";
import { mascotLogo, photoOfCrayons } from "./samples.ts";

type Box = readonly [left: number, top: number, right: number, bottom: number];

const cutout = (sample: () => Picture) => tracedOnce(sample, { method: "cutout" });

const largePhotoOfCrayons = () => photoOfCrayons(2000);

function placeOf({ transform }: ShapeDraft): readonly [x: number, y: number] {
  if (!transform || !("length" in transform)) throw new Error("a cutout has a place");
  return [transform[4], transform[5]];
}

async function decoded(shape: ShapeDraft): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = shape.image!.src;
  await image.decode();
  return image;
}

async function drawnOnNothing(shapes: readonly ShapeDraft[], size: HTMLCanvasElement) {
  const canvas = Object.assign(document.createElement("canvas"), {
    width: size.width,
    height: size.height,
  });
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  for (const shape of shapes) {
    ctx.setTransform(1, 0, 0, 1, ...placeOf(shape));
    ctx.drawImage(await decoded(shape), 0, 0, shape.image!.width, shape.image!.height);
  }
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const OPAQUE = 200;
  const pixelsIn = ([left, top, right, bottom]: Box) => {
    const pixels: number[] = [];
    for (let y = Math.round(top); y < bottom; y++) {
      for (let x = Math.round(left); x < right; x++) pixels.push((y * canvas.width + x) * 4);
    }
    return pixels;
  };
  return {
    opaqueShare(box: Box) {
      const pixels = pixelsIn(box);
      return pixels.filter((i) => data[i + 3]! >= OPAQUE).length / pixels.length;
    },
    colorOfOpaque(box: Box) {
      const opaque = pixelsIn(box).filter((i) => data[i + 3]! >= OPAQUE);
      return [0, 1, 2].map((c) => opaque.reduce((sum, i) => sum + data[i + c]!, 0) / opaque.length);
    },
  };
}

function boxOf(shape: ShapeDraft): Box {
  const [x, y] = placeOf(shape);
  return [x, y, x + shape.image!.width, y + shape.image!.height];
}

const holds = ([left, top, right, bottom]: Box, [x, y]: readonly [number, number]) =>
  x > left && x < right && y > top && y < bottom;

const areaOf = ([left, top, right, bottom]: Box) => (right - left) * (bottom - top);

function onTurnedSheet(x: number, y: number): [number, number] {
  const [middle, turn] = [450, -0.03];
  const [dx, dy] = [x - middle, y - middle];
  return [
    middle + dx * Math.cos(turn) - dy * Math.sin(turn),
    middle + dx * Math.sin(turn) + dy * Math.cos(turn),
  ];
}

const around = ([x, y]: readonly [number, number], by: number): Box => [
  x - by,
  y - by,
  x + by,
  y + by,
];

describe("the cutout of a photo of a drawing in crayons", () => {
  const CHARACTER = onTurnedSheet(450, 480);
  const LETTERS = onTurnedSheet(130, 108);

  it("is one image for the character and one for the letters, the larger first", async () => {
    const shapes = await cutout(photoOfCrayons);
    expect(shapes).toHaveLength(2);
    expect(shapes.every(({ image, groups, style }) => image && !groups && !style)).toBe(true);
    const [character, letters] = shapes.map(boxOf) as [Box, Box];
    expect(holds(character, CHARACTER) && !holds(character, LETTERS)).toBe(true);
    expect(holds(letters, LETTERS) && !holds(letters, CHARACTER)).toBe(true);
    expect(areaOf(character)).toBeGreaterThan(areaOf(letters));
    for (const shape of shapes) {
      const [, , right, bottom] = boxOf(shape);
      expect(shape.d).toBe(`M0 0H${shape.image!.width}V${shape.image!.height}H0Z`);
      expect(Math.max(right, bottom)).toBeLessThanOrEqual(900);
    }
  });

  it("is clear where the desk, the paper and the piece of another drawing were", async () => {
    const photo = drawnOnce(photoOfCrayons);
    const drawn = await drawnOnNothing(await cutout(photoOfCrayons), photo);
    const deskPaperAndPiece: Box[] = [
      [0, 0, 15, 900],
      around(onTurnedSheet(700, 200), 60),
      [780, 780, 900, 900],
    ];
    for (const box of deskPaperAndPiece) expect(drawn.opaqueShare(box)).toBeLessThan(0.01);
  });

  it("is opaque where a filling is, in the same color in and out of the shadow", async () => {
    const SHARE_OF_STROKES_IN_FILLING = 0.6;
    const photo = drawnOnce(photoOfCrayons);
    const drawn = await drawnOnNothing(await cutout(photoOfCrayons), photo);
    expect(drawn.opaqueShare(around(CHARACTER, 15))).toBeGreaterThan(SHARE_OF_STROKES_IN_FILLING);
    const inShadow = drawn.colorOfOpaque(around(onTurnedSheet(450, 240), 15));
    const inLight = drawn.colorOfOpaque(around(onTurnedSheet(255, 585), 12));
    const [red, green, blue] = inLight as [number, number, number];
    expect(Math.min(red, green) - blue).toBeGreaterThan(100);
    for (const c of [0, 1, 2]) expect(Math.abs(inShadow[c]! - inLight[c]!)).toBeLessThanOrEqual(24);
  });

  it("stops when it is aborted on the way", async () => {
    const stop = new AbortController();
    const photo = drawnOnce(largePhotoOfCrayons);
    const tracing = traceImage(photo, { method: "cutout", signal: stop.signal });
    setTimeout(() => stop.abort(), 20);
    await expect(tracing).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("the cutout of a logo on a flat ground", () => {
  it("is images with the white ground clear", async () => {
    const logo = drawnOnce(mascotLogo);
    const shapes = await cutout(mascotLogo);
    expect(shapes).toHaveLength(2);
    expect(holds(boxOf(shapes[0]!), [320, 200])).toBe(true);
    expect(holds(boxOf(shapes[1]!), [140, 70])).toBe(true);
    const drawn = await drawnOnNothing(shapes, logo);
    expect(drawn.opaqueShare([0, 430, 640, 480])).toBe(0);
    expect(drawn.opaqueShare([580, 0, 640, 480])).toBe(0);
    expect(drawn.opaqueShare(around([320, 120], 20))).toBe(1);
    expect(drawn.opaqueShare(around([320, 220], 20))).toBe(1);
  });
});

describe("the image of a cutout", () => {
  const [WIDTH, HEIGHT] = [1600, 1200];

  function largeRing(): HTMLCanvasElement {
    const canvas = Object.assign(document.createElement("canvas"), {
      width: WIDTH,
      height: HEIGHT,
    });
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.strokeStyle = "#1565c0";
    ctx.lineWidth = 40;
    ctx.strokeRect(70, 120, 1460, 960);
    return canvas;
  }

  it("is where the drawing is in the picture, in the pixels of the picture", async () => {
    const [ring] = await cutout(largeRing);
    const NEAR = 6;
    boxOf(ring!).forEach((side, n) => {
      expect(Math.abs(side - [50, 100, 1550, 1100][n]!)).toBeLessThanOrEqual(NEAR);
    });
  });

  it("is a WebP, or a PNG of at most 1024 pixels where the browser makes no WebP", async () => {
    const shapes = await cutout(largeRing);
    expect(shapes).toHaveLength(1);
    const image = await decoded(shapes[0]!);
    const type = /^data:(image\/\w+);base64,/.exec(image.src)?.[1];
    const along = Math.max(image.naturalWidth, image.naturalHeight);
    if (server.browser === "chromium") expect(type).toBe("image/webp");
    expect(["image/webp", "image/png"]).toContain(type);
    expect(along).toBeLessThanOrEqual(type === "image/webp" ? 1280 : 1024);
    expect(along).toBeGreaterThan(1000);
  });
});

describe.runIf(server.browser === "chromium")("speed, as on the development machine", () => {
  it("cuts a drawing out of a photo of 2000 pixels within a second and a half", async () => {
    const LIMIT_MS = 1500;
    expect(await cutout(largePhotoOfCrayons)).toHaveLength(2);
    const ms = await bestTraceMs(
      "traceImage, cutout",
      largePhotoOfCrayons,
      { method: "cutout" },
      LIMIT_MS,
    );
    expect(ms).toBeLessThan(LIMIT_MS);
  });
});
