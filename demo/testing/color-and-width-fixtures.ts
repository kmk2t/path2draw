// Twelve small pictures as saved drawings (the `data` option of `draw`). The golden images in
// testing/golden/ have the same names: what the canvas, the PNG and the SVG have to look like.
import { type DrawingData, draw } from "path2draw";
import { onTestFinished } from "vitest";

export const SIZE = 120;

type Transform = readonly [number, number, number, number, number, number];

function path<const S extends object>(
  id: string,
  z: string,
  d: string,
  style: S,
  transform?: Transform,
) {
  return { type: "path" as const, id, z, d, style, ...(transform ? { transform } : {}) };
}

function stroke<const S extends object>(id: string, z: string, points: number[], style: S) {
  return { type: "stroke" as const, id, z, points, style };
}

function scene<T extends { id: string }>(shapes: T[], background: string | undefined = "#ffffff") {
  return {
    schema: 1 as const,
    width: SIZE,
    height: SIZE,
    ...(background === undefined ? {} : { background }),
    shapes: Object.fromEntries(shapes.map((s) => [s.id, s])) as Record<string, T>,
  };
}

// A five-pointed star (self-intersecting; the center is knocked out with evenodd)
const star = "M60 70 L72.9 109.8 L39.1 85.2 L80.9 85.2 L47.1 109.8 Z";

const sceneOf = {
  "fill-basic": scene([
    path("r", "D", "M10 10 H70 V60 H10 Z", { fillStyle: "#e4572e" }),
    path("c", "G", "M90 60 A30 30 0 1 1 30 60 A30 30 0 1 1 90 60 Z", { fillStyle: "#2a9d8f" }),
    path("t", "K", "M60 70 L110 110 L20 110 Z", { fillStyle: "#6a4c93" }),
  ]),
  evenodd: scene([
    path("nz", "D", "M5 5 H55 V55 H5 Z M15 15 H45 V45 H15 Z", {
      fillStyle: "#1e78dc",
      fillRule: "nonzero",
    }),
    path("eo", "G", "M65 5 H115 V55 H65 Z M75 15 H105 V45 H75 Z", {
      fillStyle: "#1e78dc",
      fillRule: "evenodd",
    }),
    path("star", "K", star, {
      fillStyle: "#f5b700",
      fillRule: "evenodd",
      strokeStyle: "#333333",
      lineWidth: 2,
    }),
  ]),
  "stroke-styles": scene([
    path("butt", "D", "M15 20 H105", { strokeStyle: "#333333", lineWidth: 10, lineCap: "butt" }),
    path("round", "G", "M15 40 H105", { strokeStyle: "#333333", lineWidth: 10, lineCap: "round" }),
    path("square", "K", "M15 60 H105", {
      strokeStyle: "#333333",
      lineWidth: 10,
      lineCap: "square",
    }),
    path("miter", "P", "M15 105 L35 80 L55 105", {
      strokeStyle: "#e4572e",
      lineWidth: 8,
      lineJoin: "miter",
    }),
    path("round-join", "S", "M65 105 L85 80 L105 105", {
      strokeStyle: "#2a9d8f",
      lineWidth: 8,
      lineJoin: "round",
    }),
  ]),
  "miter-limit": scene([
    // A sharp corner. The default miterLimit is 10 in canvas and 4 in SVG, so compare with the defaults to find the discrepancy
    path("sharp", "D", "M46 115 L60 50 L74 115", {
      strokeStyle: "#6a4c93",
      lineWidth: 12,
      lineJoin: "miter",
    }),
    path("limit2", "G", "M15 110 L40 80 L65 110", {
      strokeStyle: "#e4572e",
      lineWidth: 6,
      lineJoin: "miter",
      miterLimit: 2,
    }),
  ]),
  arcs: scene([
    path("pie", "D", "M60 60 L100 60 A40 40 0 0 1 60 100 Z", { fillStyle: "#e4572e" }),
    path("big", "G", "M60 60 L20 60 A40 40 0 1 1 60 20 Z", {
      fillStyle: "rgba(30,120,220,0.6)",
      strokeStyle: "#1b4d8a",
      lineWidth: 2,
    }),
    path("ellipse", "K", "M10 110 A25 8 0 1 0 60 110 A25 8 0 1 0 10 110", {
      strokeStyle: "#2a9d8f",
      lineWidth: 2,
    }),
  ]),
  transform: scene([
    path(
      "box",
      "D",
      "M-15 -15 H15 V15 H-15 Z",
      { fillStyle: "#6a4c93" },
      [0.866, 0.5, -0.5, 0.866, 30, 30],
    ),
    path(
      "scaled",
      "G",
      "M0 0 H10 V10 H0 Z",
      { fillStyle: "#2a9d8f", strokeStyle: "#111111", lineWidth: 1 },
      [4, 0, 0, 3, 60, 60],
    ),
    path("skew", "K", "M0 0 H20 V20 H0 Z", { fillStyle: "#f5b700" }, [1, 0, 0.6, 1, 10, 90]),
  ]),
  dash: scene([
    path("d1", "D", "M10 20 H110", { strokeStyle: "#333333", lineWidth: 4, lineDash: [10, 5] }),
    path("d2", "G", "M10 40 H110", {
      strokeStyle: "#333333",
      lineWidth: 4,
      lineDash: [10, 5],
      lineDashOffset: 7,
    }),
    path("d3", "K", "M10 60 H110", {
      strokeStyle: "#e4572e",
      lineWidth: 4,
      lineDash: [12, 4, 2],
      lineCap: "round",
    }),
    path("d4", "P", "M60 105 m-35 0 a35 35 0 1 1 70 0", {
      strokeStyle: "#2a9d8f",
      lineWidth: 3,
      lineDash: [6, 6],
    }),
  ]),
  alpha: scene([
    path("a", "D", "M10 10 H80 V80 H10 Z", { fillStyle: "#e4572e", globalAlpha: 0.5 }),
    path("b", "G", "M40 40 H110 V110 H40 Z", { fillStyle: "#1e78dc", globalAlpha: 0.5 }),
    // alpha on both fill and stroke. Canvas applies them separately (the overlapping inner half gets darker)
    path("both", "K", "M20 90 H60 V115 H20 Z", {
      fillStyle: "#2a9d8f",
      strokeStyle: "#111111",
      lineWidth: 10,
      globalAlpha: 0.4,
    }),
  ]),
  freehand: scene([
    stroke("s1", "D", [10, 100, 25, 60, 45, 40, 65, 55, 80, 90, 100, 100, 110, 60, 100, 20], {
      strokeStyle: "#2a9d8f",
      lineWidth: 5,
      lineCap: "round",
      lineJoin: "round",
    }),
    stroke("s2", "G", [10, 10, 40, 20, 70, 10, 110, 25], {
      strokeStyle: "#e4572e",
      lineWidth: 3,
      lineCap: "round",
    }),
  ]),
  tap: scene([
    stroke("t1", "D", [40, 60, 40, 60], {
      strokeStyle: "#2a9d8f",
      lineWidth: 24,
      lineCap: "round",
      lineJoin: "round",
    }),
    stroke("t2", "G", [85.5, 40.25, 85.5, 40.25], {
      strokeStyle: "#e4572e",
      lineWidth: 8,
      lineCap: "round",
      lineJoin: "round",
    }),
  ]),
  "curves-no-background": scene(
    [
      path("cubic", "D", "M10 100 C 30 10, 80 110, 110 20", {
        strokeStyle: "#1b4d8a",
        lineWidth: 6,
        lineCap: "round",
      }),
      path("quad", "G", "M10 20 Q 60 120 110 20 Z", {
        fillStyle: "rgba(228,87,46,0.7)",
        strokeStyle: "#333333",
        lineWidth: 2,
      }),
    ],
    undefined,
  ),
  "z-order": scene([
    // Insertion order and drawing order are reversed (the larger z is on top)
    path("top", "V", "M30 30 H90 V90 H30 Z", {
      fillStyle: "#f5b700",
      strokeStyle: "#333333",
      lineWidth: 3,
    }),
    path("bottom", "D", "M10 10 H70 V70 H10 Z", { fillStyle: "#6a4c93" }),
    path("mid", "K", "M50 50 H110 V110 H50 Z", { fillStyle: "#2a9d8f" }),
  ]),
};

/**
 * How many pixels of a picture may differ from its golden image (0.5%; WebKit rounds the ends of a thin
 * curved line a little differently from the browser that drew the golden images, so 1% there).
 */
export const GOLDEN_RATIO_LIMIT = navigator.userAgent.includes("Chrome") ? 0.005 : 0.01;

/** Every picture by its name. */
export const fixtures = sceneOf as unknown as Record<keyof typeof sceneOf, DrawingData>;

/** A drawing of `scene` on a canvas of 120 by 120 pixels (a pixel ratio of 1, whatever the screen has). */
export function drawScene(scene: DrawingData) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `display:block;width:${SIZE}px;aspect-ratio:1`;
  document.body.append(canvas);
  // The context that draw gets is this one: drawn by the CPU (not the GPU), and read back without a copy.
  // The golden images are drawn that way.
  canvas.getContext("2d", { willReadFrequently: true });
  const drawing = draw(canvas, { data: scene, maxPixelRatio: 1 });
  onTestFinished(() => drawing.destroy());
  return { canvas, drawing };
}
