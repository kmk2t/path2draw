// Real check of the plugin: asks a fresh `claude -p` with the local plugin for a rough sketch, and draws on the screen it opens.
// Usage: node scripts/real-check-plugin.mjs
// A fake `open` on PATH records the URL (the real one would start the default browser), then Playwright draws and presses Done.
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { launchOptions } from "../testing/launch-options.mjs";

const plugin = resolve(import.meta.dirname, "../../../plugins/rakugaki");
const work = join(tmpdir(), `rakugaki-r7-plugin-${Date.now()}`);
const bin = join(work, "bin");
mkdirSync(bin, { recursive: true });
const recorded = join(work, "opened-url.txt");
writeFileSync(join(bin, "open"), `#!/bin/sh\nprintf '%s' "$1" > "${recorded}"\n`);
chmodSync(join(bin, "open"), 0o755);

const prompt =
  "Let me draw a rough login screen. I will draw in this PC's browser (not on a phone). Do not ask questions; once you have read the PNG, say in one sentence what is drawn.";
const child = spawn(
  "claude",
  ["-p", "--plugin-dir", plugin, "--allowedTools", "Bash", "Read", "--", prompt],
  { cwd: work, env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }, stdio: "pipe" },
);
let stdout = "";
let stderr = "";
child.stdout.on("data", (d) => {
  stdout += String(d);
});
child.stderr.on("data", (d) => {
  stderr += String(d);
});
const exit = new Promise((r) => child.on("exit", r));

let url = "";
for (let i = 0; i < 1200 && !url; i++) {
  if (existsSync(recorded)) url = readFileSync(recorded, "utf8");
  else await new Promise((r) => setTimeout(r, 100));
  if (child.exitCode !== null) break;
}
if (url) {
  console.log("the skill ran the CLI with --open; the fake open got a URL");
  const browser = await chromium.launch(launchOptions);
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
    await page.goto(url);
    await page.getByLabel("Drawing", { exact: true }).waitFor();
    const box = await page.getByLabel("Drawing", { exact: true }).boundingBox();
    const at = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
    // a box with two small marks: a rough login form
    for (const [a, b] of [
      [at(0.3, 0.2), at(0.7, 0.2)],
      [at(0.7, 0.2), at(0.7, 0.8)],
      [at(0.7, 0.8), at(0.3, 0.8)],
      [at(0.3, 0.8), at(0.3, 0.2)],
      [at(0.35, 0.4), at(0.65, 0.4)],
      [at(0.35, 0.55), at(0.65, 0.55)],
    ]) {
      await page.mouse.move(...a);
      await page.mouse.down();
      await page.mouse.move(...b, { steps: 10 });
      await page.mouse.up();
    }
    await page.getByRole("button", { name: "Done" }).click();
    await page.waitForFunction(() =>
      document.querySelector("#status")?.textContent?.startsWith("Sent"),
    );
  } finally {
    await browser.close();
  }
} else {
  console.log("no URL was recorded (the skill did not run the CLI with --open)");
}
const timer = setTimeout(() => child.kill("SIGTERM"), 180000);
const code = await exit;
clearTimeout(timer);
console.log(`claude exit=${code}`);
console.log(`--- claude stdout ---\n${stdout.trim()}`);
console.log(`--- claude stderr ---\n${stderr.trim()}`);
console.log(`work=${work}`);
