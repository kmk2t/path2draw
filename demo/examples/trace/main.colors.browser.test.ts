import { draw, imageShape } from "path2draw";
import { traceImage } from "path2draw/trace";
import { describe, expect, it } from "vitest";
import { server } from "vitest/browser";
import {
  bestTraceMs,
  blank,
  differentShare,
  drawnOn,
  drawnOnce,
  logoColor,
  type Picture,
  penColor,
  seamsBetweenColors,
  tracedOnce,
} from "../../testing/traced.ts";
import { coloredLogo, inkOfColoredPens, photoOfColoredPens, photoOfCrayons } from "./samples.ts";

async function loaded(src: string): Promise<Picture> {
  const image = new Image();
  image.src = src;
  await image.decode();
  const ctx = blank(image);
  ctx.drawImage(image, 0, 0);
  return ctx.canvas;
}

describe("the shapes of a few colors over the sample", () => {
  const DIFFERENT_SHARE_LIMIT = 0.0001;

  it.each([
    ["colored pens", photoOfColoredPens, inkOfColoredPens, penColor],
    ["colored logo", coloredLogo, coloredLogo, logoColor],
  ])("%s: cover each color and nothing else", async (_, sample, ink, look) => {
    const truth = drawnOnce(ink);
    const traced = drawnOn("#fff", truth, await tracedOnce(sample, { colors: 8 }));
    expect(differentShare(truth, traced, look)).toBeLessThanOrEqual(DIFFERENT_SHARE_LIMIT);
  });

  it("leaves no seam where two colors of the logo meet", async () => {
    const shapes = await tracedOnce(coloredLogo, { colors: 8 });
    const seams = seamsBetweenColors(drawnOnce(coloredLogo), shapes);
    expect(seams.boundary).toBeGreaterThan(1000);
    expect(seams.through).toBe(0);
  });

  it.each([3, 6, 16])("covers the crayons on paper on a desk (colors: %i)", async (colors) => {
    const photo = drawnOnce(photoOfCrayons);
    const drawn = drawnOn("#fff", photo, await tracedOnce(photoOfCrayons, { colors }));
    const middleOf = (left: number, top: number) => {
      const SIDE = 60;
      const sum = [0, 0, 0];
      let covered = 0;
      for (let y = top; y < top + SIDE; y++) {
        for (let x = left; x < left + SIDE; x++) {
          const i = (y * photo.width + x) * 4;
          if (drawn[i + 2]! > 250) continue;
          covered++;
          for (let c = 0; c < 3; c++) sum[c]! += drawn[i + c]!;
        }
      }
      const [r, , b] = sum.map((v) => v / covered) as [number, number, number];
      return { share: covered / SIDE ** 2, blueness: b - r };
    };
    const [blue, yellow] = [middleOf(421, 440), middleOf(414, 220)];
    expect(blue.share).toBeGreaterThan(0.5);
    expect(blue.blueness).toBeGreaterThan(30);
    expect(yellow.share).toBeGreaterThan(0.5);
    expect(yellow.blueness).toBeLessThan(-30);
  });

  it.each([2, 3, 6])(
    "draws no streak across the crayons: no control point flies off (colors: %i)",
    async (colors) => {
      const flungOff: string[] = [];
      for (const { d } of await tracedOnce(photoOfCrayons, { colors })) {
        for (const [, curves] of (d as string).matchAll(/c([^a-z]+)/g)) {
          const numbers = curves!.match(/-?(\d*\.)?\d+/g)!.map(Number);
          for (let i = 0; i < numbers.length; i += 6) {
            const [x1, y1, x2, y2, x, y] = numbers.slice(i, i + 6) as number[];
            const reach = Math.max(Math.hypot(x1!, y1!), Math.hypot(x2! - x!, y2! - y!));
            if (reach > 2 * Math.hypot(x!, y!) + 8)
              flungOff.push(numbers.slice(i, i + 6).join(" "));
          }
        }
      }
      expect(flungOff).toEqual([]);
    },
  );

  it.each([8, 16])("makes no thin shape along the edges of a JPEG (colors: %i)", async (colors) => {
    const truth = drawnOnce(coloredLogo);
    const board = blank({ width: 800, height: 600 }).canvas;
    const { image } = await imageShape(truth, draw(board, { width: 800, height: 600 }));
    expect(image?.src.startsWith("data:image/jpeg")).toBe(true);
    const fromJpeg = await traceImage(await loaded(image!.src), { colors });
    expect(fromJpeg).toHaveLength((await tracedOnce(coloredLogo, { colors })).length);
    const share = differentShare(truth, drawnOn("#fff", truth, fromJpeg), logoColor);
    expect(share).toBeLessThanOrEqual(DIFFERENT_SHARE_LIMIT);
    expect(seamsBetweenColors(truth, fromJpeg).through).toBe(0);
  });
});

describe.runIf(server.browser === "chromium")("speed, as on the development machine", () => {
  it("traces colored pens of 2000 pixels within a second", async () => {
    const LIMIT_MS = 1000;
    const { width, height } = drawnOnce(photoOfColoredPens);
    expect(Math.max(width, height)).toBe(2000);
    const ms = await bestTraceMs(
      "traceImage, 8 colors",
      photoOfColoredPens,
      { colors: 8 },
      LIMIT_MS,
    );
    expect(ms).toBeLessThan(LIMIT_MS);
  });
});
