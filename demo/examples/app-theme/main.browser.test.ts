import { beforeEach, describe, expect, it, vi } from "vitest";
import { $, frames, openPage } from "../../testing/page.ts";
import { eventually } from "../../testing/wait.ts";
import html from "./index.html?raw";

const LOOKS = ["default", "compact", "soft", "flat"] as const;
const WIDTHS = { wide: 1000, phone: 390 } as const;

const app = () => $("#app");
const look = (name: string) => $<HTMLButtonElement>(`#looks [data-look="${name}"]`);
const knob = (name: string) => $<HTMLInputElement>(`#knobs [data-name="${name}"]`);
const variable = (name: string) => app().style.getPropertyValue(name);
const css = () => $("#css").textContent;
function move(name: string, value: string) {
  knob(name).value = value;
  knob(name).dispatchEvent(new Event("input", { bubbles: true }));
}
const shown = () =>
  [...app().querySelectorAll<HTMLElement>("*")].filter((part) => part.checkVisibility());

// The contrast of two colors as the browser computed them (rgb() or color(srgb …)), by WCAG
function luminance(color: string): number {
  const numbers = (color.match(/[\d.]+/g) ?? []).map(Number);
  const scale = color.startsWith("color(") ? 1 : 255;
  const [r = 0, g = 0, b = 0] = numbers.slice(0, 3).map((part) => {
    const share = part / scale;
    return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(one: string, other: string): number {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b) as [
    number,
    number,
  ];
  return (light + 0.05) / (dark + 0.05);
}

// A module runs once for each address, and every test needs the page anew
const VISITS = [
  () => import("./main.ts"),
  () => import("./main.ts?visit-2"),
  () => import("./main.ts?visit-3"),
  () => import("./main.ts?visit-4"),
  () => import("./main.ts?visit-5"),
  () => import("./main.ts?visit-6"),
  () => import("./main.ts?visit-7"),
  () => import("./main.ts?visit-8"),
  () => import("./main.ts?visit-9"),
  () => import("./main.ts?visit-10"),
];
let visits = 0;
// The color that is seen behind a part: its own, or that of the first part around it that has one
function backgroundBehind(part: Element): string {
  const color = getComputedStyle(part).backgroundColor;
  const clear = /^rgba\(.*, 0\)$|\/ 0\)$|^transparent$/.test(color);
  if (!clear || !part.parentElement) return color;
  return backgroundBehind(part.parentElement);
}

beforeEach(async () => {
  expect(openPage(html)).toBeNull();
  const visit = VISITS[visits++];
  if (!visit) throw new Error("add a visit to VISITS for this test");
  await visit();
  await frames();
});

describe("the page app-theme", () => {
  it("starts with the app as it comes: no variable, and Default pressed", () => {
    expect(app().getAttribute("style") ?? "").not.toContain("--p2d-");
    expect(look("default").getAttribute("aria-pressed")).toBe("true");
    expect(css()).toBe("/* No variable is set: the app as it comes. */");
    expect(knob("--p2d-radius").value).toBe("10");
    expect(knob("--p2d-radius").previousElementSibling?.textContent).toBe("not set");
  });

  it("a look sets its variables on the container, and shows them as CSS", async () => {
    look("compact").click();
    await frames();
    expect(variable("--p2d-space")).toBe("3px");
    expect(variable("--p2d-radius")).toBe("6px");
    expect(look("compact").getAttribute("aria-pressed")).toBe("true");
    expect(look("default").getAttribute("aria-pressed")).toBe("false");
    expect(knob("--p2d-radius").value).toBe("6");
    expect(css()).toContain("#app {\n");
    expect(css()).toContain("  --p2d-radius: 6px;\n");
    expect(getComputedStyle($(".p2d-button", app())).borderTopLeftRadius).toBe("6px");
    look("default").click();
    expect(app().getAttribute("style") ?? "").not.toContain("--p2d-");
  });

  it("a slider sets one variable, on top of the look, and no look is pressed any more", async () => {
    look("soft").click();
    move("--p2d-radius", "4");
    await frames();
    expect(variable("--p2d-radius")).toBe("4px");
    expect(variable("--p2d-space")).toBe("5px");
    expect(knob("--p2d-radius").previousElementSibling?.textContent).toBe("4px");
    expect(css()).toContain("  --p2d-radius: 4px;\n");
    expect(document.querySelectorAll('#looks [aria-pressed="true"]')).toHaveLength(0);
    expect(getComputedStyle($(".p2d-button", app())).borderTopLeftRadius).toBe("4px");
  });

  it("the slider of --p2d-motion makes the app answer slower, or at once", async () => {
    const time = () => getComputedStyle($(".p2d-button", app())).transitionDuration.split(", ")[0];
    move("--p2d-motion", "2");
    expect(variable("--p2d-motion")).toBe("2");
    expect(css()).toContain("  --p2d-motion: 2;\n");
    expect(time()).toBe("0.2s");
    move("--p2d-motion", "0");
    expect(time()).toBe("0s");
  });

  it("an accent color comes with the color of the words on it, white or near black", async () => {
    look("default").click();
    move("--p2d-accent", "#ffd43b");
    expect(variable("--p2d-accent")).toBe("#ffd43b");
    expect(variable("--p2d-accent-fg")).toBe("#111111");
    move("--p2d-accent", "#5f3dc4");
    expect(variable("--p2d-accent-fg")).toBe("#ffffff");
    await frames();
    const tool = getComputedStyle($(".p2d-radio:checked + .p2d-tool-face", app()));
    expect(contrast(tool.color, tool.backgroundColor)).toBeGreaterThanOrEqual(4.5);
  });

  it("Copy puts the CSS on the clipboard and says so", async () => {
    look("compact").click();
    const written = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    $<HTMLButtonElement>("#copy").click();
    await eventually(() => expect($("#status").textContent).toBe("Copied."));
    expect(written).toHaveBeenCalledWith(css());
    written.mockRejectedValue(new Error("not allowed"));
    $<HTMLButtonElement>("#copy").click();
    await eventually(() => expect($("#status").textContent).toContain("Could not copy"));
    written.mockRestore();
  });
});

describe("the looks of the page", () => {
  it.each(LOOKS)(
    "%s: nothing leaves the app, and the words can be read, wide and on a phone",
    async (name) => {
      look(name).click();
      for (const width of Object.values(WIDTHS)) {
        app().style.width = `${width}px`;
        app().style.height = "600px";
        await frames();
        const room = app().getBoundingClientRect();
        const outside = shown()
          .filter((part) => part.matches("button, label, input, .p2d-tool-face"))
          .filter((part) => {
            const box = part.getBoundingClientRect();
            return (
              box.left < room.left - 1 || box.right > room.right + 1 || box.bottom > room.bottom + 1
            );
          })
          .map((part) => `${width}: ${part.className} ${part.textContent}`);
        expect(outside).toEqual([]);
        const words = shown().filter((part) => !part.children.length && part.textContent?.trim());
        expect(words.length).toBeGreaterThan(5);
        // 0.6875rem: 11px where the page leaves the size of the text to the reader
        const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
        expect(
          Math.min(...words.map((part) => Number.parseFloat(getComputedStyle(part).fontSize))),
        ).toBeGreaterThanOrEqual(0.6875 * rem);
        // the colors of a tool change over a moment
        await eventually(() => {
          const tool = getComputedStyle($(".p2d-radio:checked + .p2d-tool-face", app()));
          expect(contrast(tool.color, tool.backgroundColor)).toBeGreaterThanOrEqual(4.5);
          const plain = getComputedStyle($(".p2d-radio:not(:checked) + .p2d-tool-face", app()));
          const behind = backgroundBehind($(".p2d-radio:not(:checked) + .p2d-tool-face", app()));
          expect(contrast(plain.color, behind)).toBeGreaterThanOrEqual(4.5);
        });
      }
    },
  );
});
// 時間を測るための一時的な行
