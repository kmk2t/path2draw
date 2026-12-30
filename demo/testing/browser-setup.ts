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

// WebKit on a CI runner stops for 3 to 5 s, once, when it paints its first page with a canvas. It
// does so here, in the start of the run, and not in the first test, which has a limit of its own.
const first = document.createElement("div");
first.style.cssText =
  "position:fixed;inset:0;border-radius:9px;box-shadow:0 1px 9px #0004;background:#fff";
first.innerHTML =
  '<svg viewBox="0 0 24 24" width="24"><path d="M4 4L20 20" stroke="#000"/></svg><button>a</button><canvas width="800" height="600"></canvas>';
document.body.append(first);
first.querySelector("canvas")?.getContext("2d")?.fillRect(9, 9, 99, 99);
for (let i = 0; i < 3; i++) await new Promise((painted) => requestAnimationFrame(painted));
first.remove();
