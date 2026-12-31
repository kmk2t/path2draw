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
// is 40 high. A line starts where the pen comes down, and goes the way a hand writes it.
const P =
  "M8 72C14 68 18 63 20 58C20 85 20 112 20 138C20 116 20 96 20 80C20 66 29 57 41 57" +
  "C54 57 61 66 61 78C61 90 53 98 41 98C32 98 25 94 20 87";
const ATH =
  "M117 65C112 59 106 57 100 57C87 57 79 66 79 78C79 90 87 98 97 98C109 98 117 88 117 74L117 58" +
  "C117 68 117 76 117 84C117 94 121 98 127 98C139 98 148 66 150 26C150 46 150 66 150 84" +
  "C150 94 155 98 162 98C178 98 200 50 202 22C203 5 189 3 189 22C189 50 189 80 189 98" +
  "C189 80 199 58 210 58C221 58 221 75 221 86C221 94 225 98 231 96";
const CROSSBAR = "M135 58L168 58";
const TWO = "M251 27C251 12 262 3 276 3C291 3 301 13 301 27C301 50 270 70 250 98L306 98";
const DRAW =
  "M361 65C356 59 350 57 344 57C331 57 323 66 323 78C323 90 331 98 341 98C353 98 361 88 361 74L361 3" +
  "C361 30 361 60 361 84C361 94 365 98 371 98C381 98 388 78 389 58C389 72 389 86 389 98" +
  "C389 76 395 58 411 59" +
  "M464 65C459 59 453 57 447 57C434 57 426 66 426 78C426 90 434 98 444 98C456 98 464 88 464 74L464 58" +
  "C464 68 464 76 464 84C464 94 468 98 474 98C484 98 490 78 491 58C491 80 493 98 505 98" +
  "C517 98 521 80 521 60C521 80 523 98 535 98C550 98 555 76 550 58C553 67 562 68 570 63";

const LINE_WIDTH = 9;
const SECONDS = 2.8;
const LOGOS = {
  "logo-light.svg": { ink: "#1f2328", blue: "#1c7ed6" },
  "logo-dark.svg": { ink: "#e6edf3", blue: "#4dabf7" },
};

async function logoSVG({ lines, lineWidth, seconds, modules }) {
  const { draw } = await import(modules.draw);
  const { toAnimatedSVG } = await import(modules.animate);
  const canvas = document.createElement("canvas");
  document.body.append(canvas);
  // Without a background the logo lies on the page. An infinite canvas is as large as its shapes
  const drawing = draw(canvas);
  drawing.update(
    lines.map(([id, d, strokeStyle]) => ({
      id,
      d,
      style: { strokeStyle, lineWidth, lineCap: "round", lineJoin: "round" },
      groups: ["logo"],
    })),
  );
  drawing.update([{ id: "logo", motion: { type: "draw", duration: seconds, delay: 0.3 } }]);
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
      lines: [
        ["p", P, ink],
        ["ath", ATH, ink],
        ["crossbar", CROSSBAR, ink],
        ["two", TWO, blue],
        ["draw", DRAW, ink],
      ],
      lineWidth: LINE_WIDTH,
      seconds: SECONDS,
      modules: { draw: "/@id/path2draw", animate: "/@id/path2draw/animate" },
    });
    writeFileSync(resolve(demo, "../media", name), `${svg}\n`);
    console.log(`${name} ${(svg.length / 1000).toFixed(1)} kB`);
  }
} finally {
  await browser.close();
  await server.close();
}
