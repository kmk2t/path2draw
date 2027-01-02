// Writes the heading "Examples" of the README, which moves, with the page that makes them (readme/):
//   node scripts/heading.mjs    media/heading-wide-light.svg and three more
// It needs Chromium: bunx playwright install chromium-headless-shell (in demo/)
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";

const demo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const server = await createServer({ root: demo, logLevel: "error" });
await server.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(`${server.resolvedUrls.local[0]}readme/`);
  await page.locator("figure a[download]").first().waitFor({ state: "attached" });
  const files = await page.locator("figure a[download]").evaluateAll((links) =>
    links.map((link) => ({
      download: `heading-${link.closest("figure").id}.svg`,
      href: link.href,
    })),
  );
  for (const { download, href } of files) {
    const svg = decodeURIComponent(href.slice(href.indexOf(",") + 1));
    writeFileSync(resolve(demo, "../media", download), `${svg}\n`);
    console.log(`${download} ${(svg.length / 1000).toFixed(1)} kB`);
  }
} finally {
  await browser.close();
  await server.close();
}
