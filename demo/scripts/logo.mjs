// Draws the logo of the README with path2draw, and writes it as an SVG that moves:
//   node scripts/logo.mjs    media/logo-light.svg and media/logo-dark.svg
// It needs Chromium: bunx playwright install chromium-headless-shell (in demo/)
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";

const demo = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// In the units of the hello of the demo: the line the letters stand on is at 98, and a small letter
// is 40 high. Each line of the name (`d`) comes from a shape (`from`), one letter after the other
// (`step`). A shape is an open line that ends where it starts, and starts near the start of its letter:
// a closed one (`Z`) would run there and back along the letter on its way. The letters of a word meet where one line ends and the next starts.
const LINES = [
  {
    id: "p",
    d: "M8 72C14 68 18 63 20 58C20 85 20 112 20 138C20 116 20 96 20 80C20 66 29 57 41 57C54 57 61 66 61 78C61 90 53 98 41 98C32 98 25 94 20 87",
    from: "M24.5 52.1C17.6 56.1 13 63.5 13 72C13 84.7 23.3 95 36 95C48.7 95 59 84.7 59 72C59 59.3 48.7 49 36 49C31.8 49 27.9 50.1 24.5 52.1",
    step: 0,
  },
  {
    id: "a",
    d: "M117 65C112 59 106 57 100 57C87 57 79 66 79 78C79 90 87 98 97 98C109 98 117 88 117 74L117 58C117 68 117 76 117 84C117 94 121 98 127 98",
    from: "M102.2 60.1L96 49L71 94L121 94L102.2 60.1",
    step: 1,
  },
  {
    id: "t",
    d: "M127 98C139 98 148 66 150 26C150 46 150 66 150 84C150 94 155 98 162 98",
    from: "M150 48L150 96",
    step: 2,
  },
  {
    id: "crossbar",
    d: "M135 58L168 58",
    from: "M126 72L174 72",
    step: 2,
  },
  {
    id: "h",
    d: "M162 98C178 98 200 50 202 22C203 5 189 3 189 22C189 50 189 80 189 98C189 80 199 58 210 58C221 58 221 75 221 86C221 94 225 98 231 96",
    from: "M228 86L228 51L186 51L186 93L228 93L228 86",
    step: 3,
  },
  {
    id: "two",
    d: "M251 27C251 12 262 3 276 3C291 3 301 13 301 27C301 50 270 70 250 98L306 98",
    from: "M242.8 50.9L267.5 48.9L277 26L286.5 48.9L311.2 50.9L292.4 67L298.2 91.1L277 78.2L255.8 91.1L261.6 67L242.8 50.9",
    step: 4,
  },
  {
    id: "d",
    d: "M361 65C356 59 350 57 344 57C331 57 323 66 323 78C323 90 331 98 341 98C353 98 361 88 361 74L361 3C361 30 361 60 361 84C361 94 365 98 371 98",
    from: "M356.4 90L346 96L325.2 84L325.2 60L346 48L366.8 60L366.8 84L356.4 90",
    step: 5,
  },
  {
    id: "r",
    d: "M371 98C381 98 388 78 389 58C389 72 389 86 389 98C389 76 395 58 411 59",
    from: "M384 50L406 72L384 94",
    step: 6,
  },
  {
    id: "a-2",
    d: "M464 65C459 59 453 57 447 57C434 57 426 66 426 78C426 90 434 98 444 98C456 98 464 88 464 74L464 58C464 68 464 76 464 84C464 94 468 98 474 98",
    from: "M454 54.7L446 46L422 72L446 98L470 72L454 54.7",
    step: 7,
  },
  {
    id: "w",
    d: "M474 98C484 98 490 78 491 58C491 80 493 98 505 98C517 98 521 80 521 60C521 80 523 98 535 98C550 98 555 76 550 58C553 67 562 68 570 63",
    from: "M492 86L509 58L526 86L543 58L560 86",
    step: 8,
  },
];

const LINE_WIDTH = 9;
// In seconds: how long the shapes stay, how much later each letter starts, how long one takes
const WAIT = 1.1;
const STEP = 0.09;
const SECONDS = 0.85;
const LOGOS = {
  "logo-light.svg": { ink: "#1f2328", blue: "#1c7ed6" },
  "logo-dark.svg": { ink: "#e6edf3", blue: "#4dabf7" },
};

async function logoSVG({ lines, lineWidth, modules }) {
  const { draw } = await import(modules.draw);
  const { toAnimatedSVG } = await import(modules.animate);
  const canvas = document.createElement("canvas");
  document.body.append(canvas);
  // Without a background the logo lies on the page. An infinite canvas is as large as its shapes
  const drawing = draw(canvas);
  drawing.update(
    lines.map(({ id, d, strokeStyle, motion }) => ({
      id,
      d,
      style: { strokeStyle, lineWidth, lineCap: "round", lineJoin: "round" },
      motion,
      groups: ["logo"],
    })),
  );
  return toAnimatedSVG(drawing);
}

const server = await createServer({ root: demo, logLevel: "error" });
await server.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]);
  for (const [name, { ink, blue }] of Object.entries(LOGOS)) {
    const svg = await page.evaluate(logoSVG, {
      lines: LINES.map(({ id, d, from, step }) => ({
        id,
        d,
        strokeStyle: id === "two" ? blue : ink,
        // `to: "in"`: who asked for less motion sees the name, not the shapes
        motion: {
          type: "morph",
          to: "in",
          d: from,
          duration: SECONDS,
          delay: Number((WAIT + step * STEP).toFixed(2)),
        },
      })),
      lineWidth: LINE_WIDTH,
      modules: { draw: "/@id/path2draw", animate: "/@id/path2draw/animate" },
    });
    writeFileSync(resolve(demo, "../media", name), `${svg}\n`);
    console.log(`${name} ${(svg.length / 1000).toFixed(1)} kB`);
  }
} finally {
  await browser.close();
  await server.close();
}
