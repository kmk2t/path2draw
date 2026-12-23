import type { DrawingData, PathStyle, ShapeImage } from "path2draw";
import { paintedCanvas } from "./pictures.ts";

const src = paintedCanvas(60, 40, (ctx) => {
  for (const [i, color] of ["#e03131", "#2f9e44", "#1971c2", "#f59f00", "#333", "#ddd"].entries()) {
    ctx.fillStyle = color;
    ctx.fillRect((i % 3) * 20, i < 3 ? 0 : 20, 20, 20);
  }
}).toDataURL("image/png");

type Matrix = [number, number, number, number, number, number];

const scene = (shape: object): DrawingData =>
  ({
    schema: 2,
    width: 120,
    height: 120,
    background: "#fff",
    shapes: { a: { type: "path", id: "a", z: "G", ...shape } },
  }) as unknown as DrawingData;

const path = (d: string, style: PathStyle, transform?: Matrix) =>
  scene({ d, style, ...(transform && { transform }) });

const picture = (
  colors: Partial<ShapeImage>,
  style: PathStyle = {},
  transform: Matrix = [1.5, 0, 0, 1.5, 15, 30],
) =>
  scene({ d: "M0 0H60V40H0Z", image: { src, width: 60, height: 40, ...colors }, style, transform });

const SHADOW = {
  shadowColor: "rgba(20, 20, 60, 0.7)",
  shadowBlur: 10,
  shadowOffsetX: 10,
  shadowOffsetY: 14,
} satisfies PathStyle;
const TURNED: Matrix = [0.9, 0.5, -0.5, 0.9, 55, 10];
const BOX = "M0 0H50V50H0Z";

export const effects = {
  "shadow-of-a-fill": path(BOX, { fillStyle: "#e4572e", ...SHADOW }, TURNED),
  "shadow-of-a-see-through-fill": path(
    BOX,
    { fillStyle: "#e4572e", globalAlpha: 0.5, ...SHADOW },
    TURNED,
  ),
  "shadow-of-a-line": path("M20 30L90 30L30 80", {
    strokeStyle: "#2a9d8f",
    lineWidth: 10,
    ...SHADOW,
  }),
  "one-shadow-of-a-fill-and-its-line": path(
    BOX,
    { fillStyle: "rgba(245, 183, 0, 0.5)", strokeStyle: "#333", lineWidth: 8, ...SHADOW },
    TURNED,
  ),
  "sharp-shadow": path(BOX, { fillStyle: "#6a4c93", ...SHADOW, shadowBlur: 0 }, TURNED),
  blur: path(BOX, { fillStyle: "#1e78dc", strokeStyle: "#111", lineWidth: 6, blur: 3 }, TURNED),
  "strong-blur": path(BOX, { fillStyle: "#1e78dc", blur: 12 }, TURNED),
  "blur-and-shadow": path(BOX, { fillStyle: "#e4572e", blur: 3, ...SHADOW }, TURNED),
  "from-outside-the-sheet": path(
    BOX,
    { fillStyle: "#e4572e", strokeStyle: "#333", lineWidth: 6, ...SHADOW, shadowOffsetX: 80 },
    [1, 0, 0, 1, -60, 20],
  ),
  "picture-shadow": picture({}, SHADOW),
  "picture-blur": picture({}, { blur: 4, globalAlpha: 0.8 }),
  grayscale: picture({ grayscale: 1 }),
  sepia: picture({ sepia: 0.8 }),
  brightness: picture({ brightness: 1.4 }),
  contrast: picture({ contrast: 0.5 }),
  "all-at-once": picture(
    { grayscale: 0.4, sepia: 0.5, brightness: 1.2, contrast: 1.5 },
    { blur: 1.5, ...SHADOW },
    TURNED,
  ),
} satisfies Record<string, DrawingData>;

export const shadowOfWords = scene({
  d: "M0 0H80V72H0Z",
  text: { value: "Ab", size: 60, family: "sans-serif" },
  style: { fillStyle: "#e4572e", ...SHADOW },
  transform: [1, 0, 0, 1, 15, 20],
});
