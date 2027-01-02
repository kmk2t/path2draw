import { describe, expect, it, onTestFinished } from "vitest";
import { userEvent } from "vitest/browser";
import { drawLine, fire, frames, setup } from "../../testing/app-main-mount.ts";
import { openLayers } from "../../testing/ui.ts";

const SIZES = { wide: [1000, 640], phone: [390, 700] } as const;

function mount(size: keyof typeof SIZES) {
  const mounted = setup({}, ...SIZES[size]);
  // 44px targets, as on a phone; the browsers of the tests have a mouse
  if (size === "phone") mounted.root.style.setProperty("--p2d-target", "44px");
  const { root } = mounted;
  const one = (selector: string) => {
    const found = root.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`the app has no ${selector}`);
    return found;
  };
  return { ...mounted, one };
}

describe.each(["wide", "phone"] as const)("the look of the app (%s)", (size) => {
  it("the icons and the words of all tools are on one line, with or without a menu", async () => {
    const { root } = mount(size);
    await frames();
    const tops = (selector: string) =>
      [...root.querySelectorAll<HTMLElement>(`.p2d-app-tools ${selector}`)]
        .filter((part) => part.checkVisibility())
        .map((part) => Math.round(part.getBoundingClientRect().top));
    expect(tops(".p2d-tool-slot .p2d-icon").length).toBeGreaterThan(0);
    expect(new Set(tops(".p2d-tool-face > .p2d-icon")).size).toBe(1);
    expect(new Set(tops(".p2d-tool-label")).size).toBe(1);
    const bottom = (selector: string) =>
      root.querySelector<HTMLElement>(selector)!.getBoundingClientRect().bottom;
    expect(
      Math.abs(bottom(".p2d-paint-button > .p2d-caption") - bottom(".p2d-tool-label")),
    ).toBeLessThanOrEqual(1);
  });

  it("the corner mark of a menu stays under the word of its tool", async () => {
    const { root } = mount(size);
    await frames();
    const faces = [...root.querySelectorAll<HTMLElement>(".p2d-tool-slot .p2d-tool-face")].filter(
      (face) => face.checkVisibility(),
    );
    expect(faces.length).toBeGreaterThan(0);
    for (const face of faces) {
      const label = face.querySelector<HTMLElement>(".p2d-tool-label")!.getBoundingClientRect();
      const box = face.getBoundingClientRect();
      const mark = getComputedStyle(face, "::after");
      const topOfTheMark =
        box.bottom - Number.parseFloat(mark.bottom) - 2 * Number.parseFloat(mark.borderTopWidth);
      expect(label.bottom).toBeLessThanOrEqual(topOfTheMark + 0.5);
    }
  });

  it("what floats over the drawing has one border and one shadow", async () => {
    const { app, canvas, one } = mount(size);
    drawLine(canvas);
    app.tool = "select";
    app.drawing.select([app.drawing.shapes[0]!.id]);
    one(".p2d-paint-button").click();
    await frames();
    const looks = [".p2d-selection", ".p2d-paint-panel", ".p2d-menu", ".p2d-zoom-panel"].map(
      (selector) => {
        const style = getComputedStyle(one(selector));
        return `${style.borderTopColor} | ${style.boxShadow}`;
      },
    );
    expect(new Set(looks).size).toBe(1);
    expect(looks[0]).not.toContain("none");
  });

  it("the chosen line of a menu has the tint of the chosen layer and a check mark", async () => {
    const { root, one } = mount(size);
    // A tool of a menu is the chosen line of that menu once it is the tool in use
    one(".p2d-tool-slot .p2d-radio").click();
    await frames();
    const probe = document.createElement("i");
    probe.style.backgroundColor = "var(--_p2d-tint)";
    root.append(probe);
    const tint = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const chosen = one('.p2d-menu button[aria-checked="true"]');
    const other = one('.p2d-menu button[aria-checked="false"]');
    expect(getComputedStyle(chosen).backgroundColor).toBe(tint);
    expect(getComputedStyle(chosen).color).toBe(getComputedStyle(other).color);
    expect(getComputedStyle(chosen, "::after").content).toBe('""');
    expect(
      Number.parseFloat(getComputedStyle(chosen, "::after").borderBottomWidth),
    ).toBeGreaterThan(0);
    expect(getComputedStyle(other, "::after").content).toBe("none");
  });

  it("the widths are one track with the choice raised on it, as Line and Fill", async () => {
    const { root, one } = mount(size);
    one(".p2d-paint-button").click();
    await frames();
    const color = (value: string) => {
      const probe = document.createElement("i");
      probe.style.backgroundColor = value;
      root.append(probe);
      const computed = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return computed;
    };
    const chips = [
      ...root.querySelectorAll<HTMLElement>(".p2d-paint-panel .p2d-widths > .p2d-chip"),
    ];
    expect(chips.length).toBeGreaterThan(1);
    // One track: the same background behind every width, with no gap between them
    for (const chip of chips) {
      expect(getComputedStyle(chip).backgroundColor).toBe(color("var(--_p2d-hover)"));
    }
    chips.slice(1).forEach((chip, i) => {
      expect(chip.getBoundingClientRect().left).toBeCloseTo(
        (chips[i] as HTMLElement).getBoundingClientRect().right,
        0,
      );
    });
    const chosen = one(".p2d-paint-panel .p2d-widths .p2d-radio:checked + .p2d-chip-face");
    const other = one(".p2d-paint-panel .p2d-widths .p2d-radio:not(:checked) + .p2d-chip-face");
    expect(getComputedStyle(chosen).backgroundColor).toBe(color("var(--_p2d-surface)"));
    expect(getComputedStyle(chosen).borderTopColor).toBe(color("var(--_p2d-border)"));
    expect(getComputedStyle(chosen).boxShadow).not.toBe("none");
    expect(getComputedStyle(other).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(other).boxShadow).toBe("none");
  });

  it("Save is the one thing filled with the accent, once there is something to save; the chosen tool has a tint", async () => {
    const { root, one, app } = mount(size);
    await frames();
    const color = (value: string) => {
      const probe = document.createElement("i");
      probe.style.backgroundColor = value;
      root.append(probe);
      const computed = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return computed;
    };
    const [accent, accentFg] = [color("var(--_p2d-accent)"), color("var(--_p2d-accent-fg)")];
    const save = one(".p2d-export > .p2d-button");
    const tool = one(".p2d-radio:checked + .p2d-tool-face");
    const other = one(".p2d-radio:not(:checked) + .p2d-tool-face");
    // The tint is the mark under the icon, over the surface of the tool
    expect(getComputedStyle(tool, "::before").backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(tool, "::before").backgroundColor).not.toBe(
      color("var(--_p2d-accent)"),
    );
    expect(getComputedStyle(other, "::before").content).toBe("none");
    expect(getComputedStyle(tool).backgroundColor).toBe(getComputedStyle(other).backgroundColor);
    expect(getComputedStyle(tool).color).toBe(getComputedStyle(other).color);
    // Nothing to save yet: Save is as quiet as the buttons beside it
    expect((save as HTMLButtonElement).disabled).toBe(true);
    expect(getComputedStyle(save).backgroundColor).not.toBe(accent);
    app.drawing.update([
      { id: "square", z: "V", d: "M100 100h80v80h-80Z", style: { fillStyle: "#2f9e44" } },
    ]);
    await frames();
    expect((save as HTMLButtonElement).disabled).toBe(false);
    expect(getComputedStyle(save).backgroundColor).toBe(accent);
    expect(getComputedStyle(save).color).toBe(accentFg);
    const filled = [...root.querySelectorAll<HTMLElement>(".p2d-button, .p2d-tool-face")].filter(
      (element) => element.offsetParent && getComputedStyle(element).backgroundColor === accent,
    );
    expect(filled).toEqual([save]);
  });

  it("Line and Fill are one track with the choice raised on it, as every choice of one among a few", async () => {
    const { root, one } = mount(size);
    one(".p2d-paint-button").click();
    await frames();
    const variable = (name: string, property: "color" | "backgroundColor" = "color") => {
      const probe = document.createElement("i");
      probe.style[property] = `var(--_p2d-${name})`;
      root.append(probe);
      const color = getComputedStyle(probe)[property];
      probe.remove();
      return color;
    };
    const clear = "rgba(0, 0, 0, 0)";
    const look = (part: Element) => {
      const { borderTopColor, backgroundColor, boxShadow, fontWeight } = getComputedStyle(part);
      return { borderTopColor, backgroundColor, boxShadow, fontWeight };
    };
    const track = one(".p2d-paint-panel .p2d-paint-target");
    const chosen = look(one('.p2d-paint-panel .p2d-target[aria-checked="true"]'));
    const other = look(one('.p2d-paint-panel .p2d-target[aria-checked="false"]'));
    expect(getComputedStyle(track).backgroundColor).toBe(variable("hover", "backgroundColor"));
    expect(chosen.borderTopColor).toBe(variable("border"));
    expect(chosen.backgroundColor).toBe(variable("surface", "backgroundColor"));
    expect(chosen.boxShadow).not.toBe("none");
    expect(other).toEqual({
      borderTopColor: clear,
      backgroundColor: clear,
      boxShadow: "none",
      fontWeight: "400",
    });

    // The same choice as radio buttons (the repeat of a motion, the method of a conversion)
    const seg = document.createElement("div");
    seg.className = "p2d-seg";
    seg.innerHTML =
      '<label class="p2d-seg-item"><input class="p2d-radio" type="radio" name="look" checked /><span class="p2d-seg-face">One</span></label>' +
      '<label class="p2d-seg-item"><input class="p2d-radio" type="radio" name="look" /><span class="p2d-seg-face">Two</span></label>';
    root.append(seg);
    const [first, second] = seg.querySelectorAll(".p2d-seg-face");
    if (!first || !second) throw new Error("the track has no two faces");
    expect(getComputedStyle(seg).backgroundColor).toBe(getComputedStyle(track).backgroundColor);
    expect(look(first)).toEqual(chosen);
    expect(look(second)).toEqual(other);
    seg.remove();
  });
});

describe("small things that tell what the app can do", () => {
  it("each line of the Save menu has an icon, as the lines of the menus of the tools have", async () => {
    const { root, canvas } = setup({}, 1000, 640);
    drawLine(canvas);
    await frames();
    const items = [...root.querySelectorAll<HTMLElement>(".p2d-export-menu [role=menuitem]")];
    expect(items.length).toBeGreaterThan(1);
    for (const item of items) {
      expect(item.querySelector(".p2d-icon svg")).not.toBeNull();
      expect(item.textContent?.trim()).not.toBe("");
    }
    const drawn = items.map((item) => item.querySelector("path")?.getAttribute("d"));
    expect(new Set(drawn).size).toBe(items.length);
  });

  it("a tool tells its key to the pointer and to a screen reader", () => {
    const { root } = setup({}, 1000, 640);
    const pen = root.querySelector<HTMLInputElement>('.p2d-toolbar input[value="pen"]');
    expect(pen?.getAttribute("aria-keyshortcuts")).toBe("P");
    expect(pen?.closest("label")?.title).toBe("Pen (P)");
    const keys = [...root.querySelectorAll(".p2d-toolbar input[aria-keyshortcuts]")].map((radio) =>
      radio.getAttribute("aria-keyshortcuts"),
    );
    expect(keys).toContain("Shift+R");
    expect(keys.length).toBeGreaterThanOrEqual(6);
  });

  it("on a phone on its side, neither the tools nor Color have a word under the icon", async () => {
    const { root } = setup({}, 800, 360);
    await frames();
    expect(
      root.querySelector(".p2d-app")?.hasAttribute("data-p2d-low") ??
        root.hasAttribute("data-p2d-low"),
    ).toBe(true);
    const words = [
      ...root.querySelectorAll<HTMLElement>(".p2d-app-tools .p2d-tool-label"),
      ...root.querySelectorAll<HTMLElement>(".p2d-app-paint > .p2d-paint-button > .p2d-caption"),
    ].filter((word) => word.checkVisibility());
    expect(words.length).toBeGreaterThan(1);
    expect(words.map((word) => word.textContent)).toContain("Color");
    for (const word of words) expect(word.getBoundingClientRect().width).toBeLessThanOrEqual(1);
  });

  it("the hint of the page is a pill in the middle of the paper, with the icon of the pen before the words", async () => {
    const { root, canvas, app } = setup({ labels: { drawHere: "Draw here" } }, 1000, 640);
    await frames();
    const hint = root.querySelector<HTMLElement>(".p2d-app-hint") as HTMLElement;
    const icon = hint.querySelector<HTMLElement>(".p2d-icon") as HTMLElement;
    expect(hint.textContent).toBe("Draw here");
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(icon.innerHTML).toBe(
      root.querySelector('.p2d-tool[data-tool="pen"] .p2d-icon')?.innerHTML,
    );
    const [pill, paper, picture] = [hint, canvas, icon].map((e) => e.getBoundingClientRect());
    expect(Number.parseFloat(getComputedStyle(hint).borderTopLeftRadius)).toBeGreaterThanOrEqual(
      pill!.height / 2,
    );
    expect(getComputedStyle(hint).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(pill!.left + pill!.width / 2).toBeCloseTo(paper!.left + paper!.width / 2, 0);
    expect(picture!.left).toBeGreaterThan(pill!.left);
    expect(picture!.right).toBeLessThan(pill!.right);
    expect(picture!.width).toBeGreaterThan(0);
    // With a shape on the paper, the pill is gone
    app.drawing.update([
      { id: "square", z: "V", d: "M100 100h80v80h-80Z", style: { fillStyle: "#2f9e44" } },
    ]);
    await frames();
    expect(getComputedStyle(hint).display).toBe("none");
  });

  it("the hint of the page goes away while the first text is typed, and comes back when nothing was typed", async () => {
    const { root, canvas, app } = setup(
      { tool: "text", labels: { drawHere: "Draw here" } },
      1000,
      640,
    );
    await frames();
    const hint = root.querySelector<HTMLElement>(".p2d-app-hint") as HTMLElement;
    expect(getComputedStyle(hint).visibility).toBe("visible");
    fire(canvas, "pointerdown", [0.3, 0.3]);
    fire(canvas, "pointerup", [0.3, 0.3]);
    await frames();
    const field = root.querySelector<HTMLTextAreaElement>(".p2d-app-canvas + textarea");
    expect(field).not.toBeNull();
    expect(getComputedStyle(hint).visibility).toBe("hidden");
    field?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await frames();
    expect(root.querySelector(".p2d-app-canvas + textarea")).toBeNull();
    expect(app.drawing.shapes).toHaveLength(0);
    expect(getComputedStyle(hint).visibility).toBe("visible");
  });
});

describe("the list of shapes and the panel of the styles", () => {
  it("the little picture of a row is filled by its shape, however small on the page", async () => {
    const { root, app } = setup({}, 1000, 640);
    app.drawing.update([
      { id: "tiny", z: "V", d: "M100 100h6v6h-6Z", style: { fillStyle: "#e03131" } },
    ]);
    openLayers(root);
    await frames();
    const inked = [...root.querySelectorAll<HTMLCanvasElement>("canvas.p2d-layer-thumb")].map(
      (thumb) => {
        const { data } = thumb
          .getContext("2d", { willReadFrequently: true })!
          .getImageData(0, 0, thumb.width, thumb.height);
        let colored = 0;
        for (let i = 0; i < data.length; i += 4) {
          const [r = 0, g = 0, b = 0] = [data[i], data[i + 1], data[i + 2]];
          if (Math.max(r, g, b) - Math.min(r, g, b) > 60) colored++;
        }
        return colored / (thumb.width * thumb.height);
      },
    );
    // the square is about four fifths of the side of its picture
    expect(inked).toHaveLength(1);
    expect(inked[0]).toBeGreaterThan(0.4);
  });

  it("on a wide screen, the path data is set in under Position & size, and stays one press away", async () => {
    const { root, canvas, app } = setup({}, 1000, 640);
    drawLine(canvas);
    app.drawing.select([app.drawing.shapes[0]!.id]);
    openLayers(root);
    await frames();
    const part = (name: string) =>
      root.querySelector<HTMLElement>(`.p2d-inspector details[data-section="${name}"]`)!;
    expect(part("geometry").nextElementSibling).toBe(part("path"));
    expect(part("path").checkVisibility()).toBe(true);
    const left = (name: string) =>
      part(name).querySelector("summary")!.getBoundingClientRect().left;
    expect(left("path")).toBeGreaterThan(left("geometry") + 4);
    expect(left("effects")).toBe(left("geometry"));
  });
});

describe("the color and the width of a selected shape", () => {
  function withASquare(style: Record<string, string | number>) {
    const mounted = setup({}, 1000, 640);
    mounted.app.drawing.update([{ id: "square", z: "V", d: "M100 100h80v80h-80Z", style }]);
    mounted.app.drawing.select(["square"]);
    openLayers(mounted.root);
    return mounted;
  }

  it("the dot of Color details shows no color for a line that is off, not a color to start from", async () => {
    const { root, app } = withASquare({ fillStyle: "#2f9e44" });
    await frames();
    const line = root.querySelector<HTMLButtonElement>(
      '.p2d-inspector .p2d-target[data-target="stroke"]',
    );
    line?.click();
    await frames();
    const dot = root.querySelector<HTMLElement>(".p2d-inspector .p2d-palette .p2d-color-preview")!;
    expect(dot.dataset.empty).toBe("true");
    expect(getComputedStyle(dot, "::after").borderTopStyle).toBe("solid");
    app.drawing.update([{ id: "square", style: { fillStyle: "#2f9e44", strokeStyle: "#e03131" } }]);
    await frames();
    expect(dot.dataset.empty).toBeUndefined();
    expect(dot.style.getPropertyValue("--p2d-swatch")).not.toBe("");
  });

  it("the bar over a selection has a line before what is done to the whole of it: Duplicate and Delete", async () => {
    const mounted = setup({ tool: "select" }, 1000, 640);
    mounted.app.drawing.update([
      { id: "square", z: "V", d: "M100 100h80v80h-80Z", style: { fillStyle: "#2f9e44" } },
    ]);
    mounted.app.drawing.select(["square"]);
    await frames();
    const bar = mounted.root.querySelector<HTMLElement>(".p2d-selection") as HTMLElement;
    expect(bar.hidden).toBe(false);
    const shown = [...bar.querySelectorAll<HTMLElement>(":scope > .p2d-button")].filter(
      (button) => !button.hidden,
    );
    const first = shown.findIndex((button) => button.hasAttribute("data-p2d-acts"));
    expect(shown[first]?.getAttribute("aria-label")).toBe("Duplicate");
    expect(shown[first + 1]?.getAttribute("aria-label")).toBe("Delete");
    expect(first).toBeGreaterThan(0);
    const line = getComputedStyle(shown[first] as HTMLElement, "::before");
    const narrow = bar.hasAttribute("data-p2d-narrow");
    expect(line.content).toBe(narrow ? "none" : '""');
    if (!narrow) {
      expect(line.borderInlineStartWidth).toBe("1px");
      // The line is in the room between the two groups
      const room =
        (shown[first] as HTMLElement).getBoundingClientRect().left -
        (shown[first - 1] as HTMLElement).getBoundingClientRect().right;
      expect(room).toBeGreaterThan(
        (shown[1] as HTMLElement).getBoundingClientRect().left -
          (shown[0] as HTMLElement).getBoundingClientRect().right,
      );
    }
    // Where the bar is narrow, the spacing of a phone stays as it was
    bar.setAttribute("data-p2d-narrow", "");
    expect(getComputedStyle(shown[first] as HTMLElement, "::before").content).toBe("none");
    expect(getComputedStyle(shown[first] as HTMLElement).marginInlineStart).toBe("0px");
  });

  it("with a mouse, a layer shows its buttons under the pointer, with the focus, when chosen, and the one that is on", async () => {
    const { root, app } = withASquare({ fillStyle: "#2f9e44" });
    app.drawing.update([
      { id: "other", z: "W", d: "M10 10h20v20h-20Z", style: { fillStyle: "#e03131" } },
    ]);
    await frames();
    const rows = [...root.querySelectorAll<HTMLElement>(".p2d-layer-row")];
    const chosen = rows.find((row) => row.getAttribute("aria-current") === "true") as HTMLElement;
    const other = rows.find((row) => row !== chosen) as HTMLElement;
    const shown = (row: HTMLElement) =>
      [...row.querySelectorAll<HTMLElement>(".p2d-layer-button")].map(
        (button) => `${button.dataset.action} ${getComputedStyle(button).opacity}`,
      );
    const mouse = matchMedia("(hover: hover) and (pointer: fine)").matches;
    await userEvent.hover(chosen);
    await frames();
    expect(shown(chosen)).toEqual(["hide 1", "lock 1", "delete 1"]);
    expect(shown(other)).toEqual(
      mouse ? ["hide 0", "lock 0", "delete 0"] : ["hide 1", "lock 1", "delete 1"],
    );
    await userEvent.hover(other);
    await frames();
    expect(shown(other)).toEqual(["hide 1", "lock 1", "delete 1"]);
    await userEvent.hover(chosen);
    other.querySelector<HTMLElement>('[data-action="lock"]')?.click();
    await frames();
    // Locked: the lock stays in sight as the mark of it
    expect(shown(other)).toEqual(
      mouse ? ["hide 0", "lock 1", "delete 0"] : ["hide 1", "lock 1", "delete 1"],
    );
    other.focus();
    await frames();
    if (other.matches(":focus-visible")) {
      expect(shown(other)).toEqual(["hide 1", "lock 1", "delete 1"]);
    }
  });

  it("the three widths come before the exact width, as in the panel of the color button", async () => {
    const { root } = withASquare({ strokeStyle: "#1f2328", lineWidth: 4 });
    await frames();
    const three = root.querySelector(".p2d-inspector .p2d-widths")!;
    const exact = root.querySelector('.p2d-inspector input[id$="-lineWidth"]')!;
    expect(three.checkVisibility() && exact.checkVisibility()).toBe(true);
    expect(three.compareDocumentPosition(exact) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("the swatches of the details stand on one line, the one for more colors too", async () => {
    // The panel is as wide as 18 letters: with the 15px letters of the example pages it is at its narrowest
    document.documentElement.style.fontSize = "15px";
    onTestFinished(() => {
      document.documentElement.style.removeProperty("font-size");
    });
    const { root } = withASquare({ strokeStyle: "#1f2328", lineWidth: 4 });
    await frames();
    const swatches = [
      ...root.querySelectorAll<HTMLElement>(".p2d-inspector .p2d-palette-swatches .p2d-chip-face"),
    ].filter((face) => face.checkVisibility());
    expect(swatches.length).toBeGreaterThanOrEqual(7);
    const tops = new Set(swatches.map((face) => Math.round(face.getBoundingClientRect().top)));
    expect([...tops]).toHaveLength(1);
    const boxes = swatches.map((face) => face.getBoundingClientRect());
    for (const [i, box] of boxes.entries()) {
      const before = boxes[i - 1];
      if (before) expect(box.left).toBeGreaterThanOrEqual(before.right - 0.5);
    }
  });

  it("what is folded away is a line as wide as the panel, with a chevron at its end that turns", async () => {
    const { root } = withASquare({ strokeStyle: "#1f2328", lineWidth: 4 });
    await frames();
    const parts = [...root.querySelectorAll<HTMLDetailsElement>(".p2d-inspector > details")].filter(
      (part) => part.checkVisibility() && part.dataset.section !== "path",
    );
    expect(parts.length).toBeGreaterThanOrEqual(3);
    const inspector = root.querySelector(".p2d-inspector")!.getBoundingClientRect();
    for (const part of [
      ...parts,
      root.querySelector<HTMLDetailsElement>(".p2d-inspector .p2d-color-more")!,
    ]) {
      const summary = part.querySelector("summary")!;
      const chevron = () => getComputedStyle(summary, "::after");
      expect(getComputedStyle(summary).listStyleType).toBe("none");
      expect(chevron().content).toBe('""');
      expect(Number.parseFloat(chevron().borderBottomWidth)).toBeGreaterThan(0);
      expect(summary.getBoundingClientRect().width).toBeGreaterThan(inspector.width * 0.8);
      const closed = chevron().transform;
      part.open = !part.open;
      expect(chevron().transform).not.toBe(closed);
      part.open = !part.open;
    }
    for (const part of parts) {
      expect(Number.parseFloat(getComputedStyle(part).borderTopWidth)).toBeGreaterThan(0);
    }
    const title = getComputedStyle(root.querySelector(".p2d-layers-title")!);
    const name = getComputedStyle(root.querySelector(".p2d-inspector legend")!);
    expect([name.color, name.fontSize, name.fontWeight, name.textTransform]).toEqual([
      title.color,
      title.fontSize,
      title.fontWeight,
      title.textTransform,
    ]);
  });

  it("a slider has its name and its value on one line, and is as wide as the panel under them", async () => {
    const { root } = withASquare({ strokeStyle: "#1f2328", lineWidth: 4 });
    await frames();
    const details = root.querySelector<HTMLDetailsElement>(".p2d-inspector .p2d-color-more")!;
    details.open = true;
    await frames();
    const rows = [
      root.querySelector<HTMLInputElement>('.p2d-inspector input[id$="-opacity"]')!,
      root.querySelector<HTMLInputElement>(".p2d-inspector .p2d-color-alpha")!,
    ].map((slider) => {
      const row = slider.parentElement!;
      const box = (part: Element) => part.getBoundingClientRect();
      return {
        row: box(row),
        name: box(row.firstElementChild!),
        value: box(row.querySelector("output")!),
        slider: box(slider),
        text: row.firstElementChild!.textContent,
      };
    });
    expect(rows.map((row) => row.text)).toEqual(["Opacity", "Color opacity"]);
    for (const { row, name, value, slider } of rows) {
      expect(name.width).toBeGreaterThan(0);
      expect(name.left).toBeCloseTo(row.left, 0);
      expect(value.right).toBeCloseTo(row.right, 0);
      expect(value.top).toBeLessThan(name.bottom);
      expect(slider.top).toBeGreaterThanOrEqual(Math.max(name.bottom, value.bottom) - 1);
      expect(slider.width).toBeCloseTo(row.width, 0);
    }
  });
});
