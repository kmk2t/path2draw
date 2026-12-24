import { describe, expect, it } from "vitest";
import colorAndWidth from "../../../examples/color-and-width/index.html?raw";
import edit from "../../../examples/edit/index.html?raw";
import eraser from "../../../examples/eraser/index.html?raw";
import openInDialog from "../../../examples/open-in-dialog/index.html?raw";
import ownToolbar from "../../../examples/own-toolbar/index.html?raw";
import pen from "../../../examples/pen/index.html?raw";
import room from "../../../examples/room/index.html?raw";
import signAndSend from "../../../examples/sign-and-send/index.html?raw";
import tools from "../../../examples/tools/index.html?raw";
import zoomAndResize from "../../../examples/zoom-and-resize/index.html?raw";
import { openPage } from "../../page.ts";
import { axeViolations, later } from "../../ui.ts";
import errors from "../errors/index.html?raw";
import mobile from "../mobile/index.html?raw";

// The pages with a pressed button (aria-pressed="true") or a .button.primary, as the page opens
const PAGES = {
  pen,
  eraser,
  tools,
  "own-toolbar": ownToolbar,
  mobile,
  "color-and-width": colorAndWidth,
  "zoom-and-resize": zoomAndResize,
  room,
  edit,
  errors,
  "open-in-dialog": openInDialog,
  "sign-and-send": signAndSend,
};

// The dark values of the real page.css, put on the root: the browser of the test is in the light scheme
function darkRootRules(): CSSStyleRule[] {
  const rules: CSSStyleRule[] = [];
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (
        !(rule instanceof CSSMediaRule) ||
        !rule.conditionText.includes("prefers-color-scheme: dark")
      )
        continue;
      for (const inner of rule.cssRules) {
        if (inner instanceof CSSStyleRule && inner.selectorText === ":root") rules.push(inner);
      }
    }
  }
  return rules;
}

function useDark(): void {
  const root = document.documentElement;
  const rules = darkRootRules();
  expect(rules.length).toBeGreaterThan(0);
  const before = root.getAttribute("style");
  for (const rule of rules) {
    for (const name of rule.style) root.style.setProperty(name, rule.style.getPropertyValue(name));
  }
  later(() => {
    if (before === null) root.removeAttribute("style");
    else root.setAttribute("style", before);
  });
}

describe("the pressed and primary buttons of the pages", () => {
  for (const scheme of ["light", "dark"] as const) {
    for (const [name, html] of Object.entries(PAGES)) {
      it(`are readable, ${name}, ${scheme} (WCAG AA, 4.5:1)`, async () => {
        openPage(html);
        if (scheme === "dark") useDark();
        const pressed = document.querySelectorAll('.button[aria-pressed="true"], .button.primary');
        expect(pressed.length).toBeGreaterThan(0);
        expect(await axeViolations(document.body, ["color-contrast"])).toEqual([]);
      });
    }
  }
});
