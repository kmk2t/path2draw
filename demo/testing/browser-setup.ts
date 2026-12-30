// Runs in every page of the browser tests, before the tests: the text is set in the fixed font, so that
// the width of a line (and with it the rows of a toolbar or a header) is the same on a Mac and on Linux.
import { FIXED_FONT_CSS, fixedFontFile, installFixedFont } from "../scripts/fixed-font.ts";
import { encodeAtOnce } from "./encoder.ts";

encodeAtOnce();

if (await installFixedFont(fixedFontFile())) {
  const style = document.createElement("style");
  style.textContent = FIXED_FONT_CSS;
  document.head.append(style);
}

// The app does not move in the tests: a test reads a color, or has axe-core read a contrast, right
// after a press, and would read a color on its way. A test of the motion itself sets --p2d-motion.
const still = document.createElement("style");
still.textContent = ":root { --p2d-motion: 0; }";
document.head.append(still);

// The first paint of the app takes WebKit 2 to 5 s on a CI runner, once in a run: it compiles the
// shaders of all that the app shows. That belongs to the start of the run, and not to the test that
// happens to be the first with the app, so the app is painted once here, before the first file.
const PAINTED = "p2d-app-was-painted";
const isWebKit = /AppleWebKit/.test(navigator.userAgent) && !/Chrome/.test(navigator.userAgent);
if (isWebKit && !sessionStorage.getItem(PAINTED)) {
  sessionStorage.setItem(PAINTED, "yes");
  const from = performance.now();
  const { mountDrawingApp } = await import("path2draw/ui");
  const { animate } = await import("path2draw/animate");
  const container = document.createElement("div");
  container.style.cssText = "width:1200px;height:700px";
  document.body.append(container);
  const app = mountDrawingApp(container, { animate, width: 800, height: 600, tool: "select" });
  const style = { fillStyle: "#ffd43b", strokeStyle: "#f59f00", lineWidth: 8 };
  app.drawing.update([{ id: "a", d: "M100 100H300V200C250 300 150 300 100 200Z", style }]);
  app.drawing.select(["a"]);
  for (let i = 0; i < 4; i++) await new Promise((painted) => requestAnimationFrame(painted));
  console.log(`LAP setup app: ${Math.round(performance.now() - from)} ms`);
  app.destroy();
  container.remove();
}
