import { describe, expect, it } from "vitest";
import { drawLine, frames, setup } from "../../testing/app-main-mount.ts";

// What a page changes with the variables of the look: --p2d-space, --p2d-text, --p2d-icon,
// --p2d-weight, --p2d-shadow, --p2d-danger and --p2d-motion, beside the eleven that were there.
function mount(variables: Record<string, string> = {}) {
  const mounted = setup({}, 1000, 640);
  for (const [name, value] of Object.entries(variables))
    mounted.root.style.setProperty(name, value);
  const style = (selector: string) => {
    const found = mounted.root.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`the app has no ${selector}`);
    return getComputedStyle(found);
  };
  const size = (selector: string) => mounted.root.querySelector(selector)!.getBoundingClientRect();
  return { ...mounted, style, size };
}

describe("the variables of the look", () => {
  it("without them, the app has its own steps", async () => {
    const { style, size } = mount();
    await frames();
    expect(style(".p2d-history .p2d-button").fontSize).toBe("13px");
    expect(style(".p2d-tool-label").fontSize).toBe("11px");
    expect(style(".p2d-tool-label").fontWeight).toBe("600");
    expect(size(".p2d-tool-face > .p2d-icon svg").width).toBe(22);
    expect(style(".p2d-history").paddingLeft).toBe("2px");
    expect(style(".p2d-export").columnGap).toBe("4px");
  });

  it("--p2d-space makes the room in and between the parts wider or narrower", async () => {
    const tight = mount({ "--p2d-space": "2px" });
    await frames();
    const narrow = tight.size(".p2d-app-tools .p2d-toolbar").width;
    expect(tight.style(".p2d-history").paddingLeft).toBe("1px");
    expect(tight.style(".p2d-export").columnGap).toBe("2px");
    tight.root.style.setProperty("--p2d-space", "8px");
    await frames();
    expect(tight.style(".p2d-history").paddingLeft).toBe("4px");
    expect(tight.style(".p2d-export").columnGap).toBe("8px");
    expect(tight.size(".p2d-app-tools .p2d-toolbar").width).toBeGreaterThan(narrow);
  });

  it("--p2d-gap still sets the room between the controls alone", async () => {
    const { style } = mount({ "--p2d-space": "2px", "--p2d-gap": "10px" });
    await frames();
    expect(style(".p2d-export").columnGap).toBe("10px");
    expect(style(".p2d-history").paddingLeft).toBe("1px");
  });

  it("--p2d-text sizes the words, and no word gets smaller than it or than 11px", async () => {
    const { root, style } = mount({ "--p2d-text": "16px" });
    await frames();
    expect(style(".p2d-history .p2d-button").fontSize).toBe("16px");
    expect(style(".p2d-tool-label").fontSize).toBe("14px");
    root.style.setProperty("--p2d-text", "10px");
    drawLine(root.querySelector<HTMLCanvasElement>("canvas")!);
    await frames();
    const sizes = [...root.querySelectorAll<HTMLElement>("*")]
      .filter((part) => part.checkVisibility() && part.textContent?.trim() && !part.children.length)
      .map((part) => Number.parseFloat(getComputedStyle(part).fontSize));
    expect(sizes.length).toBeGreaterThan(5);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(10);
  });

  it("--p2d-icon sizes the icons, and --p2d-weight the words that are bold", async () => {
    const { style, size } = mount({ "--p2d-icon": "30px", "--p2d-weight": "400" });
    await frames();
    expect(size(".p2d-tool-face > .p2d-icon svg").width).toBe(30);
    expect(size(".p2d-tool-face > .p2d-icon svg").height).toBe(30);
    expect(style(".p2d-tool-label").fontWeight).toBe("400");
  });

  it("--p2d-shadow makes the shadows of the floating parts stronger, or takes them away", async () => {
    const { root, style } = mount({ "--p2d-shadow": "0" });
    await frames();
    const alpha = () => {
      const shadow = style(".p2d-history").boxShadow;
      const colors = [...shadow.matchAll(/rgba?\(([^)]+)\)/g)].map((found) =>
        found[1]!.split(/[,/ ]+/).map(Number),
      );
      // the last shadow is the one that lifts the part; the others are its border
      const last = colors.findLast((color) => color[0] === 0 && color[1] === 0 && color[2] === 0);
      return last?.[3] ?? 1;
    };
    expect(alpha()).toBe(0);
    root.style.setProperty("--p2d-shadow", "2");
    await frames();
    const strong = alpha();
    root.style.setProperty("--p2d-shadow", "1");
    await frames();
    expect(strong).toBeGreaterThan(alpha());
    expect(alpha()).toBeGreaterThan(0);
  });

  it("--p2d-radius rounds the small corners with the large ones", async () => {
    const { root, style } = mount({ "--p2d-radius": "0px" });
    await frames();
    const radii = () =>
      [...root.querySelectorAll<HTMLElement>(".p2d-button, .p2d-tool, .p2d-toolbar")]
        .filter((part) => part.checkVisibility())
        .map((part) => getComputedStyle(part).borderTopLeftRadius);
    expect(new Set(radii())).toEqual(new Set(["0px"]));
    expect(style(".p2d-app-tools .p2d-toolbar").borderTopLeftRadius).toBe("0px");
  });

  it("--p2d-motion sets how long a control takes to answer, and 0 takes the motion away", async () => {
    const { root, style } = mount({ "--p2d-motion": "1" });
    await frames();
    const times = () => ({
      button: style(".p2d-history .p2d-button").transitionDuration.split(", ")[0],
      tool: style(".p2d-tool-face").transitionDuration.split(", ")[0],
      menu: style(".p2d-menu").transitionDuration,
    });
    root.querySelector<HTMLElement>(".p2d-tool-more")?.click();
    await frames();
    expect(root.querySelector(".p2d-menu:is(:popover-open, [data-p2d-open])")).not.toBeNull();
    const opened = getComputedStyle(
      root.querySelector(".p2d-menu:is(:popover-open, [data-p2d-open])")!,
    );
    expect(opened.transitionProperty).toBe("opacity");
    expect(opened.transitionDuration).toBe("0.16s");
    expect(times()).toMatchObject({ button: "0.1s", tool: "0.1s" });
    root.style.setProperty("--p2d-motion", "2");
    expect(times()).toMatchObject({ button: "0.2s", tool: "0.2s" });
    expect(opened.transitionDuration).toBe("0.32s");
    root.style.setProperty("--p2d-motion", "0");
    expect(times()).toMatchObject({ button: "0s", tool: "0s" });
    expect(opened.transitionDuration).toBe("0s");
  });
});
