import { traceImage } from "path2draw/trace";
import { describe, expect, it } from "vitest";
import { server } from "vitest/browser";
import {
  bestTraceMs,
  blank,
  differentShare,
  drawnOn,
  drawnOnce,
  inkOrPaper,
  pixelsOf,
  pixelsOnWhite,
  tracedOnce,
} from "../../testing/traced.ts";
import { coloredLogo, inkOfPaperDrawing, logo, photoOfFruit, photoOfPaper } from "./samples.ts";

describe("the shapes over the sample", () => {
  const SHARE_OF_ONE_SHORT_LINE = 0.0002;
  const DIFFERENT_SHARE_LIMIT = SHARE_OF_ONE_SHORT_LINE / 2;

  it.each([
    ["photo", photoOfPaper, inkOfPaperDrawing],
    ["logo", logo, logo],
  ])("%s: cover its ink and nothing else", async (_, sample, ink) => {
    const inBlack = (await tracedOnce(sample)).map(({ d }) => ({
      d,
      style: { fillStyle: "#000" },
    }));
    const truth = drawnOnce(ink);
    const share = differentShare(truth, drawnOn("#fff", truth, inBlack), inkOrPaper);
    expect(share).toBeLessThanOrEqual(DIFFERENT_SHARE_LIMIT);
  });
});

describe("a net that is one area, with too many holes for one shape", () => {
  it.each([
    ["areas", 0.5],
    ["photo", 1],
  ] as const)("shows no line where it is cut (%s)", async (method, detail) => {
    const [width, height, step] = [1500, 1000, 26];
    const net = blank({ width, height });
    net.strokeStyle = "#000";
    net.lineWidth = 7;
    for (let at = step; at < width; at += step) {
      net.stroke(new Path2D(`M${at} 10q8 250 0 490t0 490M10 ${at}q370 8 740 0t740 0`));
    }
    const shapes = await traceImage(net.canvas, { method, detail, colors: 2 });
    const black = shapes.filter(({ style }) => style!.fillStyle! < "#404040");
    expect(black.length).toBeGreaterThan(1);
    const [truth, traced] = [pixelsOf(net), drawnOn("#fff", net.canvas, shapes)];
    let inside = 0;
    let wrong = 0;
    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        const own = truth[(y * width + x) * 4]!;
        const isFlat = [-2, -1, 1, 2].every(
          (by) =>
            truth[(y * width + x + by) * 4] === own && truth[((y + by) * width + x) * 4] === own,
        );
        if (!isFlat || (own && own < 255)) continue;
        inside++;
        if (Math.abs(traced[(y * width + x) * 4]! - own) > 24) wrong++;
      }
    }
    expect(inside).toBeGreaterThan(width * height * 0.2);
    expect(wrong).toBe(0);
  });
});

describe('the method "photo" over the sample', () => {
  const FAR = 90;

  it.each([
    ["fruit", photoOfFruit, 0.01],
    ["colored logo", coloredLogo, 0.005],
  ])("%s: covers all of it in colors like its own", async (_, sample, limit) => {
    const shapes = await tracedOnce(sample, { method: "photo" });
    expect(new Set(shapes.map(({ style }) => style?.fillStyle)).size).toBeLessThanOrEqual(8);
    const picture = drawnOnce(sample);
    const truth = pixelsOnWhite(picture);
    const onWhite = drawnOn("#fff", picture, shapes);
    const onBlack = drawnOn("#000", picture, shapes);
    let far = 0;
    let through = 0;
    for (let i = 0; i < truth.length; i += 4) {
      const [r, g, b] = [0, 1, 2].map((c) => onWhite[i + c]! - truth[i + c]!) as [
        number,
        number,
        number,
      ];
      if (Math.hypot(r, g, b) > FAR) far++;
      if (Math.abs(onWhite[i]! - onBlack[i]!) > 8) through++;
    }
    const share = far / (truth.length / 4);
    expect(through).toBe(0);
    expect(share).toBeLessThanOrEqual(limit);
  });
});

describe.runIf(server.browser === "chromium")("speed, as on the development machine", () => {
  it("traces a photo of 2000 pixels within a second", async () => {
    const LIMIT_MS = 1000;
    const { width, height } = drawnOnce(photoOfPaper);
    expect(Math.max(width, height)).toBe(2000);
    expect(await bestTraceMs("traceImage", photoOfPaper, {}, LIMIT_MS)).toBeLessThan(LIMIT_MS);
  });

  it("traces with the method photo in time", async () => {
    const LIMIT_MS = 2000;
    const { width, height } = drawnOnce(photoOfFruit);
    expect(Math.max(width, height)).toBe(2000);
    const ms = await bestTraceMs(
      "traceImage, photo, 8 colors",
      photoOfFruit,
      { method: "photo" },
      LIMIT_MS,
    );
    expect(ms).toBeLessThan(LIMIT_MS);
  });
});
