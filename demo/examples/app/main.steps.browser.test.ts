import { describe, expect, it } from "vitest";
import { drawLine, frames, setup } from "../../testing/app-main-mount.ts";

// What a page changes with the variables of the look: --p2d-space, --p2d-text, --p2d-icon,
// --p2d-weight, --p2d-shadow, --p2d-danger and --p2d-motion, beside the eleven that were there,
// and the ones that tune the motion, the states and the quiet surfaces.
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

  it("the mark of the chosen tool slides from the tool before, and jumps with --p2d-motion: 0", async () => {
    const { root } = mount({ "--p2d-motion": "1" });
    await frames();
    const pick = (id: string) =>
      root.querySelector<HTMLInputElement>(`.p2d-tool[data-tool="${id}"] .p2d-radio`)?.click();
    const face = (id: string) =>
      root.querySelector<HTMLElement>(`.p2d-tool[data-tool="${id}"] .p2d-tool-face`)!;
    const sliding = (id: string) =>
      face(id)
        .getAnimations({ subtree: true })
        .filter((animation) => (animation.effect as KeyframeEffect).pseudoElement === "::before");
    expect(root.querySelector<HTMLInputElement>(".p2d-radio:checked")?.value).toBe("pen");
    pick("line");
    const [slide] = sliding("line");
    expect(sliding("line")).toHaveLength(1);
    const effect = slide?.effect as KeyframeEffect;
    expect(effect.getTiming().duration).toBe(160);
    // It starts over the tool before and ends on its own tool
    const from = face("pen").getBoundingClientRect();
    const to = face("line").getBoundingClientRect();
    const [first, last] = effect.getKeyframes();
    // Browsers write a move of 0 down in their own ways: read the move across
    const across = /^translate\((-?[\d.]+)px/.exec(String(first?.transform))?.[1];
    expect(Number(across)).toBeCloseTo(from.left - to.left, 1);
    expect(from.left - to.left).not.toBe(0);
    expect(last?.transform).toBe("none");
    expect(face("line").closest(".p2d-tool")?.hasAttribute("data-p2d-sliding")).toBe(true);
    slide?.finish();
    await frames();
    expect(face("line").closest(".p2d-tool")?.hasAttribute("data-p2d-sliding")).toBe(false);

    root.style.setProperty("--p2d-motion", "0");
    pick("pen");
    expect(sliding("pen")).toHaveLength(0);
  });

  it("--p2d-duration-fast, --p2d-duration-medium and --p2d-ease set each time and the easing, and --p2d-motion still scales them", async () => {
    const { root, style } = mount({
      "--p2d-motion": "1",
      "--p2d-duration-fast": "50ms",
      "--p2d-duration-medium": "400ms",
      "--p2d-ease": "linear",
    });
    await frames();
    const button = () => style(".p2d-history .p2d-button");
    expect(button().transitionDuration.split(", ")[0]).toBe("0.05s");
    expect(button().transitionTimingFunction.split(", ")[0]).toBe("linear");
    root.querySelector<HTMLInputElement>('.p2d-tool[data-tool="line"] .p2d-radio')?.click();
    const slide = () =>
      root
        .querySelector<HTMLElement>('.p2d-tool[data-tool="line"] .p2d-tool-face')!
        .getAnimations({ subtree: true })
        .find((animation) => (animation.effect as KeyframeEffect).pseudoElement === "::before");
    const timing = slide()?.effect?.getTiming();
    expect(timing?.duration).toBe(400);
    expect(timing?.easing).toBe("linear");
    slide()?.finish();
    root.style.setProperty("--p2d-motion", "2");
    expect(button().transitionDuration.split(", ")[0]).toBe("0.1s");
    root.style.setProperty("--p2d-motion", "0");
    expect(button().transitionDuration.split(", ")[0]).toBe("0s");
  });

  it("without --p2d-ease, the motion eases out", async () => {
    const { style } = mount();
    await frames();
    expect(style(".p2d-history .p2d-button").transitionTimingFunction.split(", ")[0]).toBe(
      "ease-out",
    );
  });

  it("--p2d-tint, --p2d-desk and --p2d-divider color what is chosen, the desk and the thin lines", async () => {
    const { root, style } = mount({
      "--p2d-tint": "rgb(255, 0, 0)",
      "--p2d-desk": "rgb(0, 128, 0)",
      "--p2d-divider": "rgb(0, 0, 255)",
    });
    await frames();
    const mark = getComputedStyle(
      root.querySelector(".p2d-radio:checked + .p2d-tool-face")!,
      "::before",
    );
    expect(mark.backgroundColor).toBe("rgb(255, 0, 0)");
    expect(style(".p2d-app-stage").backgroundColor).toBe("rgb(0, 128, 0)");
    expect(style(".p2d-history").boxShadow).toContain("rgb(0, 0, 255)");
  });

  it("--p2d-disabled dims what cannot be pressed, and --p2d-focus colors the ring of the focus", async () => {
    const { root, style } = mount({ "--p2d-disabled": "0.2", "--p2d-focus": "rgb(255, 0, 255)" });
    await frames();
    expect(style(".p2d-history .p2d-button:disabled").opacity).toBe("0.2");
    root.style.removeProperty("--p2d-disabled");
    expect(style(".p2d-history .p2d-button:disabled").opacity).toBe("0.45");
    // The ring only shows with :focus-visible, which a script cannot ask for in every browser
    const button = root.querySelector<HTMLElement>(".p2d-zoom .p2d-button:not(:disabled)")!;
    button.focus({ focusVisible: true } as FocusOptions);
    if (button.matches(":focus-visible"))
      expect(getComputedStyle(button).outlineColor).toBe("rgb(255, 0, 255)");
  });

  it("--p2d-row-actions: 1 keeps the buttons of every layer in sight with a mouse", async () => {
    const opacities = async (variables: Record<string, string>) => {
      const { root, app } = mount(variables);
      app.drawing.update([
        { id: "one", z: "V", d: "M10 10h20v20h-20Z", style: { fillStyle: "#e03131" } },
        { id: "two", z: "W", d: "M40 10h20v20h-20Z", style: { fillStyle: "#2f9e44" } },
      ]);
      await frames();
      return new Set(
        [...root.querySelectorAll<HTMLElement>(".p2d-layer-row .p2d-layer-button")]
          .filter((button) => !button.classList.contains("p2d-layer-expander"))
          .map((button) => getComputedStyle(button).opacity),
      );
    };
    const mouse = matchMedia("(hover: hover) and (pointer: fine)").matches;
    const asItComes = await opacities({});
    expect(asItComes.size).toBeGreaterThan(0);
    expect(asItComes.has("0")).toBe(mouse);
    expect(await opacities({ "--p2d-row-actions": "1" })).toEqual(new Set(["1"]));
  });
});
// 時間を測るための一時的な行
