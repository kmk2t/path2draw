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
