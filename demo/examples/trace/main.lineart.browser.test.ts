import { describe, expect, it } from "vitest";
import { server } from "vitest/browser";
import {
  bestTraceMs,
  differentShare,
  drawnOn,
  drawnOnce,
  inkOrPaper,
  logoColor,
  penColor,
  tracedOnce,
} from "../../testing/traced.ts";
import {
  coloredLogo,
  inkOfColoredPens,
  inkOfPaperDrawing,
  logo,
  photoOfColoredPens,
  photoOfCrayons,
  photoOfPaper,
} from "./samples.ts";

describe("the line art over the sample", () => {
  const DIFFERENT_SHARE_LIMIT = 0.0001;

  it.each([
    ["photo", photoOfPaper, inkOfPaperDrawing, 2, 20, inkOrPaper],
    ["logo", logo, logo, 2, 0, inkOrPaper],
    ["colored pens", photoOfColoredPens, inkOfColoredPens, 8, 20, penColor],
    ["colored logo", coloredLogo, coloredLogo, 8, 0, logoColor],
  ] as const)("%s: cover its ink", async (_, sample, ink, colors, leastLines, look) => {
    const shapes = await tracedOnce(sample, { method: "lineart", colors });
    expect(shapes.filter(({ style }) => style?.strokeStyle).length).toBeGreaterThanOrEqual(
      leastLines,
    );
    const truth = drawnOnce(ink);
    const share = differentShare(truth, drawnOn("#fff", truth, shapes), look);
    expect(share).toBeLessThanOrEqual(DIFFERENT_SHARE_LIMIT);
  });
});

const largePhotoOfCrayons = () => photoOfCrayons(2000);

describe.runIf(server.browser === "chromium")("speed, as on the development machine", () => {
  it.each([
    ["colored pens", photoOfColoredPens, 8],
    ["crayons", largePhotoOfCrayons, 6],
  ] as const)("traces with the method lineart in time (%s)", async (_, sample, colors) => {
    const LIMIT_MS = 2500;
    const { width, height } = drawnOnce(sample);
    expect(Math.max(width, height)).toBe(2000);
    const ms = await bestTraceMs(
      `traceImage, lineart, ${colors} colors`,
      sample,
      { method: "lineart", colors },
      LIMIT_MS,
    );
    expect(ms).toBeLessThan(LIMIT_MS);
  });
});
