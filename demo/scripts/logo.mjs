// Draws the logo of the README with path2draw, and writes it as an SVG that moves:
//   node scripts/logo.mjs    media/logo-light.svg and media/logo-dark.svg
// It needs Chromium: bunx playwright install chromium-headless-shell (in demo/)
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";
import { NAME_GLITCH, NAME_LINES, NAME_SECONDS, NAME_STEP } from "./name-lines.mjs";

const demo = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const LINE_WIDTH = 9;
// In seconds: how long the print letters stay before the first one starts to change
const WAIT = 1.1;
const LOGOS = {
  "logo-light.svg": { ink: "#1f2328", blue: "#1c7ed6" },
  "logo-dark.svg": { ink: "#e6edf3", blue: "#4dabf7" },
};

async function logoSVG({ lines, glitch, lineWidth, modules }) {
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
  // On the group, so that the name breaks up as one picture
  drawing.update([{ id: "logo", filter: [glitch] }]);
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
      lines: NAME_LINES.map(({ id, d, from, step }) => ({
        id,
        d,
        strokeStyle: id === "two" ? blue : ink,
        // `to: "in"`: who asked for less motion sees the written name, not the print letters
        motion: {
          type: "morph",
          to: "in",
          d: from,
          duration: NAME_SECONDS,
          delay: Number((WAIT + step * NAME_STEP).toFixed(2)),
        },
      })),
      glitch: { ...NAME_GLITCH, delay: Number((WAIT + NAME_GLITCH.delay).toFixed(2)) },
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
