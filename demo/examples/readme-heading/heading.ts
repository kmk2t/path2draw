import { draw, type ShapeData } from "path2draw";
import { toAnimatedSVG } from "path2draw/animate";

const HEIGHT = 60;
const GROUND = 55;
const PICTURE = { width: 110, height: 46 };
const TEXT_SIZE = 24;
// The letters of a heading on GitHub, so that nobody sees that this one is a picture
const FONT = `-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif`;
const WEIGHT = 600;
// In seconds
const QUIET = 3;
const DRAWN = 1.8;
const AWAY = 2.6;

export interface Heading {
  text: string;
  /** The shapes of a drawing, which come to life after the words */
  picture: readonly ShapeData[];
  width: number;
  theme: "light" | "dark";
}

/** A heading that stands still for a while. Then a pen draws the picture behind it, and it hops away. */
export function headingSVG({ text, picture, width, theme }: Heading): string {
  const drawing = draw(document.createElement("canvas"), { width, height: HEIGHT });
  const textWidth = widthOf(text);
  drawing.update([
    {
      id: "words",
      d: `M0 0H${textWidth}V${TEXT_SIZE * 1.2}H0Z`,
      text: { value: text, size: TEXT_SIZE, family: "sans-serif" },
      style: { fillStyle: "#1f2328" },
      transform: [1, 0, 0, 1, 0, 20],
    },
  ]);

  const shapes = picture.filter((shape) => !shape.hidden);
  if (shapes.length > 0) {
    drawing.update([
      {
        id: "ground",
        d: `M2 ${GROUND}C${width / 3} ${GROUND - 2} ${width / 2} ${GROUND + 3} ${width - 2} ${GROUND}`,
        style: { strokeStyle: "#868e96", lineWidth: 2, lineCap: "round" },
        motion: { type: "draw", to: "in-out", delay: QUIET, duration: 1, stay: DRAWN + AWAY },
      },
      // A group for each motion: the outer ones carry what is in them
      ...shapes.map(({ d, style, transform, text, image }, i) => ({
        ...{ id: `picture-${i}`, d, style, groups: ["ride", "hop", "pen"] },
        ...(transform && { transform }),
        ...(text && { text }),
        ...(image && { image }),
      })),
    ]);
    const x = textWidth + 20;
    putOnTheGround(drawing, x, Math.min(PICTURE.width, width - x));
    const start = QUIET + 0.6;
    drawing.update([
      { id: "pen", motion: { type: "draw", delay: start, duration: DRAWN } },
      {
        id: "hop",
        motion: {
          ...{ type: "move", x: 0, y: -4, repeat: "alternate", easing: "ease-out" },
          ...{ delay: start + DRAWN, duration: 0.16 },
        },
      },
      {
        id: "ride",
        motion: {
          ...{ type: "move", x: width - x + 10, y: 0, easing: "ease-in" },
          ...{ delay: start + DRAWN + 0.3, duration: AWAY - 0.6 },
        },
      },
    ]);
  }

  const svg = toAnimatedSVG(drawing, { theme, background: false, loop: true });
  drawing.destroy();
  // A text shape has one weight and the font of the device. The SVG can have more.
  return svg.replace(
    'font-family="sans-serif"',
    `font-family="${FONT.replaceAll('"', "'")}" font-weight="${WEIGHT}"`,
  );
}

function widthOf(text: string): number {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return 0;
  context.font = `${WEIGHT} ${TEXT_SIZE}px ${FONT}`;
  return Math.ceil(context.measureText(text).width);
}

/** Makes the picture as large as its place, and puts it down at `x` */
function putOnTheGround(drawing: ReturnType<typeof draw>, x: number, width: number): void {
  const shapes = drawing.shapes.filter((shape) => shape.groups);
  drawing.select(shapes.map(({ id }) => id));
  const box = drawing.selection.bounds;
  drawing.select([]);
  if (!box) return;
  const scale = Math.min(Math.max(width, 20) / box.width, PICTURE.height / box.height);
  const placed = new DOMMatrix()
    .translate(x, GROUND - 2)
    .scale(scale)
    .translate(-box.x, -box.bottom);
  drawing.update(
    shapes.map(({ id, transform }) => ({
      id,
      transform: placed.multiply(new DOMMatrix(transform?.slice())),
    })),
  );
}
