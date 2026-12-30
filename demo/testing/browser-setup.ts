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

// 一時的: 何を描くと WebKit が止まるかを測る
const box = (css: string, inner = "") =>
  `<div style="width:90px;height:90px;${css}">${inner}</div>`;
const VARIANTS: Record<string, string> = {
  plain: box("background:red"),
  text: box("", "text <b>b</b> <code>c</code>"),
  radius: box("background:#1c7ed6;border-radius:9px;border:1px solid #000"),
  shadow: box("background:#fff;border-radius:9px;box-shadow:0 1px 9px #0004"),
  conic: box("background:conic-gradient(red,lime,blue,red);border-radius:50%"),
  linear: box("background:linear-gradient(45deg,red,lime)"),
  svg: '<svg viewBox="0 0 24 24" width="24"><path d="M4 4L20 20A9 9 0 0 1 3 3" fill="none" stroke="#000"/></svg>',
  controls:
    '<button>a</button><select><option>a</select><input type="range"><input type="color"><input>',
  opacity: box("opacity:.5;background:red", box("background:blue;width:9px")),
  canvas: '<canvas width="800" height="600"></canvas>',
  fixed:
    '<div style="position:fixed;inset:0;overflow:auto;background:#eee"><div style="position:sticky;top:0;height:2000px;transform:translate(1px)">a</div></div>',
};
for (const [name, html] of Object.entries(VARIANTS)) {
  const element = document.createElement("div");
  const from = performance.now();
  element.innerHTML = html;
  document.body.append(element);
  const ctx = element.querySelector("canvas")?.getContext("2d");
  if (ctx) {
    ctx.fillRect(9, 9, 99, 99);
    ctx.arc(200, 200, 50, 0, 5);
    ctx.stroke();
  }
  for (let i = 0; i < 4; i++) await new Promise((painted) => requestAnimationFrame(painted));
  console.log(`LAP setup ${name}: ${Math.round(performance.now() - from)} ms`);
  element.remove();
}
