// Writes the first drawing of the demo, sample/doodle-wide.json and sample/doodle-tall.json:
//   node scripts/sample.mjs
// It is the name of the library in the lines of the logo, with a line under it. With Play, each letter
// comes from a print letter while the whole name breaks up in a glitch, and then the line is drawn.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { NAME_GLITCH, NAME_LINES, NAME_SECONDS, NAME_STEP } from "./name-lines.mjs";

const INK = "#1f2328";
const BLUE = "#1c7ed6";
// How long the print letters stay as they are, in seconds
const WAIT = 0.5;

const NAME = "name";
const UNDERLINE = "M0 7C32 -5 64 15 98 4C122 -4 144 0 162 5";
const UNDERLINE_WIDTH = 162;
const STEP_OF_THE_TWO = NAME_LINES.find(({ id }) => id === "two").step;

// `box` is what the picture takes, in the units of NAME_LINES; `path` and `twoDraw` are how far the two
// parts of the name are moved from where NAME_LINES has them
const LAYOUTS = {
  wide: {
    nameWidth: 720,
    lineWidth: 9,
    box: { x: 8, y: 3, width: 562, height: 135 },
    path: [0, 0],
    twoDraw: [0, 0],
    underline: { x: 130, y: 119, width: 373 },
  },
  // On one line the name is small on a phone: "path" above "2draw"
  tall: {
    nameWidth: 390,
    lineWidth: 8,
    box: { x: 5, y: 3, width: 322, height: 250 },
    path: [58, 0],
    twoDraw: [-245, 128],
    underline: { x: 70, y: 245, width: 211 },
  },
};

const round = (n) => Math.round(n * 10) / 10;
const seconds = (n) => Number(n.toFixed(2));

/** The path data of `d` (absolute M, L and C) with every point moved by `to` */
const placed = (d, to) =>
  d.replace(
    /(-?[\d.]+) (-?[\d.]+)/g,
    (_, x, y) => `${to(Number(x), Number(y)).map(round).join(" ")}`,
  );

function doodleOf(area, { nameWidth, lineWidth, box, path, twoDraw, underline }) {
  const scale = nameWidth / box.width;
  const left = (area.width - nameWidth) / 2;
  const top = (area.height - box.height * scale) / 2;
  const place = (x, y) => [left + (x - box.x) * scale, top + (y - box.y) * scale];
  const stretch = underline.width / UNDERLINE_WIDTH;
  const lastStep = Math.max(...NAME_LINES.map(({ step }) => step));
  const style = { strokeStyle: INK, lineWidth, lineCap: "round", lineJoin: "round" };
  // On the group, so that the whole name breaks up as one picture
  const filter = [
    {
      ...NAME_GLITCH,
      amount: round(NAME_GLITCH.amount * scale),
      delay: seconds(WAIT + NAME_GLITCH.delay),
    },
  ];
  // From the back to the front, as a drawing keeps its shapes
  const shapes = [
    {
      id: "underline",
      style: { ...style, strokeStyle: BLUE, lineWidth: round(lineWidth * 0.75) },
      motion: {
        type: "draw",
        duration: 0.6,
        delay: seconds(WAIT + lastStep * NAME_STEP + NAME_SECONDS),
      },
      d: placed(UNDERLINE, (x, y) => place(underline.x + x * stretch, underline.y + y)),
    },
    ...NAME_LINES.map(({ id, d, from, step }) => {
      const [dx, dy] = step < STEP_OF_THE_TWO ? path : twoDraw;
      const there = (x, y) => place(x + dx, y + dy);
      return {
        id,
        style: id === "two" ? { ...style, strokeStyle: BLUE } : style,
        // `to: "in"`: the drawing at rest is the written name, not the print letters
        motion: {
          type: "morph",
          to: "in",
          d: placed(from, there),
          duration: NAME_SECONDS,
          delay: seconds(WAIT + step * NAME_STEP),
        },
        groups: [NAME],
        groupFilters: { [NAME]: filter },
        d: placed(d, there),
      };
    }),
  ];
  return {
    schema: 2,
    infinite: true,
    background: "#fff",
    shapes: Object.fromEntries(
      shapes.map(({ id, ...rest }, i) => [
        id,
        { type: "path", id, z: (i + 1).toString(36), ...rest },
      ]),
    ),
  };
}

const sample = (name) => fileURLToPath(new URL(`../sample/${name}.json`, import.meta.url));
const areas = JSON.parse(readFileSync(sample("doodle-area"), "utf8"));
for (const [name, layout] of Object.entries(LAYOUTS)) {
  const json = `${JSON.stringify(doodleOf(areas[name], layout))}\n`;
  writeFileSync(sample(`doodle-${name}`), json);
  console.log(`doodle-${name}.json: ${json.length} bytes`);
}
