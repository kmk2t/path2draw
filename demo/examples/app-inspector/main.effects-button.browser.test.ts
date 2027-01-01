import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { frames, setup as mount } from "../../testing/app-main-mount.ts";
import { solidSrc } from "../../testing/pictures.ts";
import { shapeOf } from "../../testing/shapes.ts";
import { later } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

const SIZES = {
  wide: [1000, 600],
  phone: [390, 780],
} as const;

async function setup(size: keyof typeof SIZES, options: DrawingAppOptions = {}) {
  const [width, height] = SIZES[size];
  await page.viewport(width, height);
  later(() => void page.viewport(1280, 800));
  const mounted = mount({ tool: "select", ...options }, width, height);
  const { app, root } = mounted;
  const { drawing } = app;
  drawing.update([
    { id: "line", d: "M100 100L200 200", style: { strokeStyle: "#e03131", lineWidth: 5 } },
    { id: "box", d: "M250 100H350V200H250Z", style: { fillStyle: "#ffd43b" } },
    {
      id: "photo",
      d: "M0 0H80V60H0Z",
      image: { src: solidSrc("#e03131"), width: 80, height: 60 },
      transform: [1, 0, 0, 1, 100, 300],
      style: {},
    },
  ]);
  await frames();
  const part = <T extends HTMLElement>(selector: string) => root.querySelector(selector) as T;
  const button = () =>
    root.querySelector<HTMLButtonElement>(
      `.p2d-selection > button[aria-label="${options.lang === "ja" ? "効果" : "Effects"}"]`,
    );
  const side = () => part(".p2d-app-side");
  const effects = () => part<HTMLDetailsElement>('.p2d-inspector details[data-section="effects"]');
  const shadow = () => effects().querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  const press = async (...ids: string[]) => {
    drawing.select(ids);
    await frames();
    button()!.click();
    await frames();
  };
  return { ...mounted, drawing, part, button, side, effects, shadow, press };
}

function isInSight(element: Element): boolean {
  const { left, top, width, height } = element.getBoundingClientRect();
  const hit = document.elementFromPoint(left + width / 2, top + height / 2);
  return !!hit && (element.closest("label") ?? element).contains(hit);
}

describe("Effects beside the selected shapes", () => {
  for (const size of ["wide", "phone"] as const) {
    it(`opens the part Effects of the details and focuses its first control, ${size}`, async () => {
      const { side, effects, shadow, press } = await setup(size);
      for (const ids of [["box"], ["photo"], ["line", "box"]]) {
        await press(...ids);
        expect(side().checkVisibility()).toBe(true);
        expect(effects().open).toBe(true);
        expect(document.activeElement).toBe(shadow());
        const name = size === "wide" ? "summary" : ".p2d-settings-tab[aria-selected='true']";
        const named = (size === "wide" ? effects() : side()).querySelector(name)!;
        expect(named.textContent).toBe("Effects");
        expect(isInSight(named)).toBe(true);
        expect(isInSight(shadow())).toBe(true);
        expect(side().getAttribute("role")).toBe(size === "phone" ? "dialog" : null);
        await userEvent.keyboard("{Escape}");
        await frames();
      }
    });
  }

  it("has the four colors of an image in the part it opens", async () => {
    const { effects, press } = await setup("phone");
    await press("photo");
    for (const key of ["grayscale", "sepia", "brightness", "contrast"]) {
      const slider = effects().querySelector<HTMLInputElement>(`[id$="-${key}"]`)!;
      expect(slider.checkVisibility()).toBe(true);
    }
  });

  for (const size of ["wide", "phone"] as const) {
    it(`opens, changes and goes back with the keyboard alone, ${size}`, async () => {
      const { drawing, button, side, shadow } = await setup(size);
      drawing.select(["box"]);
      await frames();
      button()!.focus();
      await userEvent.keyboard("{Enter}");
      await eventually(() => expect(document.activeElement).toBe(shadow()));
      await userEvent.keyboard(" ");
      expect(shapeOf(drawing, "box")?.style.shadowColor).toBeDefined();
      await userEvent.keyboard("{Escape}");
      await frames();
      expect(side().checkVisibility()).toBe(false);
      expect(document.activeElement).toBe(button());
    });
  }

  it("gives the focus back from the button that closes the sheet", async () => {
    const { button, side, part, press } = await setup("phone");
    await press("box");
    part<HTMLButtonElement>(".p2d-layers-close").click();
    await frames();
    expect(side().checkVisibility()).toBe(false);
    expect(document.activeElement).toBe(button());
  });

  it("leaves a list that was open as it was", async () => {
    const { button, side, toggle, press } = await setup("wide");
    toggle().click();
    await press("box");
    await userEvent.keyboard("{Escape}");
    await frames();
    expect(side().checkVisibility()).toBe(true);
    expect(document.activeElement).toBe(button());
  });

  it("is called 効果 in Japanese", async () => {
    const { drawing, button } = await setup("phone", { lang: "ja" });
    drawing.select(["box"]);
    await frames();
    expect(button()?.textContent).toBe("効果");
    expect(button()?.checkVisibility()).toBe(true);
  });

  for (const options of [{ layers: false }, { inspector: false }] as const) {
    it(`is not there with ${JSON.stringify(options)}`, async () => {
      const { drawing, button, part } = await setup("wide", options);
      drawing.select(["box"]);
      await frames();
      expect(part(".p2d-selection").checkVisibility()).toBe(true);
      expect(button()).toBeNull();
    });
  }
});
// 時間を測るための一時的な行
