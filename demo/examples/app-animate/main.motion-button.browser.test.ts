import { animate } from "path2draw/animate";
import { type DrawingAppOptions, openDrawingAppDialog } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { page, server, userEvent } from "vitest/browser";
import { frames, setup as mount } from "../../testing/app-main-mount.ts";
import { solidSrc } from "../../testing/pictures.ts";
import { shapeOf } from "../../testing/shapes.ts";
import { later } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

const SIZES = {
  wide: [1000, 600],
  phone: [390, 780],
} as const;

const SHAPES = [
  { id: "box", d: "M250 100H350V200H250Z", style: { fillStyle: "#ffd43b" } },
  { id: "line", d: "M100 100L200 200", style: { strokeStyle: "#e03131", lineWidth: 5 } },
  {
    id: "words",
    d: "M100 250H200V280H100Z",
    text: { value: "Hi", size: 24, family: "sans-serif" as const },
    style: { fillStyle: "#1f2328" },
  },
  {
    id: "photo",
    d: "M0 0H80V60H0Z",
    image: { src: solidSrc("#e03131"), width: 80, height: 60 },
    transform: [1, 0, 0, 1, 100, 300] as const,
    style: {},
  },
];

async function setup(size: keyof typeof SIZES, options: DrawingAppOptions = {}) {
  const [width, height] = SIZES[size];
  await page.viewport(width, height);
  later(() => void page.viewport(1280, 800));
  const mounted = mount({ tool: "select", animate, ...options }, width, height);
  const { app, root } = mounted;
  const { drawing } = app;
  drawing.update(SHAPES);
  await frames();
  const part = <T extends HTMLElement>(selector: string) => root.querySelector(selector) as T;
  const button = () =>
    root.querySelector<HTMLButtonElement>(
      `.p2d-selection > button[aria-label="${options.lang === "ja" ? "動き" : "Motion"}"]`,
    );
  const side = () => part(".p2d-app-side");
  const motion = () => part<HTMLDetailsElement>('.p2d-inspector details[data-section="motion"]');
  const kind = () => motion().querySelector("select")!;
  const preview = () => motion().querySelector<HTMLButtonElement>(".p2d-inspector-actions button")!;
  const select = async (...ids: string[]) => {
    drawing.select(ids);
    await frames();
  };
  return { ...mounted, drawing, part, button, side, motion, kind, preview, select };
}

function isInSight(element: Element): boolean {
  const { left, top, width, height } = element.getBoundingClientRect();
  const hit = document.elementFromPoint(left + width / 2, top + height / 2);
  return !!hit && element.contains(hit);
}

describe("Motion beside the selected shape", () => {
  for (const size of ["wide", "phone"] as const) {
    it(`gives a motion and previews it with the mouse, ${size}`, async () => {
      const { drawing, root, part, button, side, motion, kind, preview, select } =
        await setup(size);
      await select("box");
      await userEvent.click(button()!);
      await frames();
      expect(motion().open).toBe(true);
      expect(document.activeElement).toBe(kind());
      const name = size === "wide" ? "summary" : ".p2d-settings-tab[aria-selected='true']";
      const named = (size === "wide" ? motion() : side()).querySelector(name)!;
      expect(named.textContent).toBe("Motion");
      expect(isInSight(named)).toBe(true);
      expect(isInSight(kind())).toBe(true);
      await userEvent.selectOptions(kind(), "blink");
      expect(shapeOf(drawing, "box")?.motion?.type).toBe("blink");
      drawing.update([{ id: "box", motion: { type: "blink", duration: 0.2 } }]);
      await userEvent.click(preview());
      expect(root.dataset.p2dMotion).toBe("preview");
      await eventually(() => expect(root.dataset.p2dMotion).toBeUndefined());
      if (size === "wide") await userEvent.keyboard("{Escape}");
      else part<HTMLButtonElement>(".p2d-layers-close").click();
      await frames();
      expect(side().checkVisibility()).toBe(false);
      expect(document.activeElement).toBe(button());
    });

    it(`gives a motion and previews it with the keyboard alone, ${size}`, async () => {
      const { drawing, root, button, side, kind, preview, select } = await setup(size);
      await select("box");
      button()!.focus();
      await userEvent.keyboard("{Enter}");
      await eventually(() => expect(document.activeElement).toBe(kind()));
      await userEvent.keyboard("b");
      await eventually(() => expect(shapeOf(drawing, "box")?.motion?.type).toBe("blink"));
      // Tab passes buttons by in Safari
      if (server.browser === "webkit") preview().focus();
      for (let i = 0; i < 12 && document.activeElement !== preview(); i++) await userEvent.tab();
      expect(document.activeElement).toBe(preview());
      await userEvent.keyboard("{Enter}");
      expect(root.dataset.p2dMotion).toBe("preview");
      await userEvent.keyboard("{Escape}");
      expect(root.dataset.p2dMotion).toBeUndefined();
      await userEvent.keyboard("{Escape}");
      await frames();
      expect(side().checkVisibility()).toBe(false);
      expect(document.activeElement).toBe(button());
    });
  }

  it("is there for one shape, text or image", async () => {
    const { button, select } = await setup("phone");
    for (const id of ["box", "line", "words", "photo"]) {
      await select(id);
      expect(button()?.checkVisibility()).toBe(true);
    }
  });

  it("works for two shapes, which can be a morph, and a group, and is off for other shapes", async () => {
    const { drawing, button, part, select } = await setup("wide");
    await select("box", "line");
    expect(button()?.disabled).toBe(false);
    await select("box", "photo");
    expect(part(".p2d-selection").checkVisibility()).toBe(true);
    expect([button()?.checkVisibility(), button()?.disabled]).toEqual([true, true]);
    drawing.group(["box", "line"]);
    await select("box", "line");
    expect(button()?.disabled).toBe(false);
    await select("box", "line", "photo");
    expect([button()?.checkVisibility(), button()?.disabled]).toEqual([true, true]);
  });

  for (const options of [
    { animate: undefined },
    { layers: false },
    { inspector: false },
  ] as const) {
    it(`is not there with ${Object.keys(options)[0]} off`, async () => {
      const { button, part, select } = await setup("wide", options);
      await select("box");
      expect(part(".p2d-selection").checkVisibility()).toBe(true);
      expect(button()).toBeNull();
    });
  }

  it("is called 動き in Japanese", async () => {
    const { button, side, select } = await setup("phone", { lang: "ja" });
    await select("box");
    expect(button()?.textContent).toBe("動き");
    button()!.click();
    await frames();
    expect(side().querySelector("[aria-selected='true']")?.textContent).toBe("動き");
  });

  it("is in the dialog too", async () => {
    const result = openDrawingAppDialog({ animate, width: 800, height: 600, tool: "select" });
    const dialog = await eventually(() => {
      const found = document.querySelector<HTMLDialogElement>("dialog.p2d-dialog");
      if (!found) throw new Error("the dialog is not open yet");
      return found;
    });
    const bar = dialog.querySelector(".p2d-selection");
    expect(bar?.querySelector('button[aria-label="Motion"]')).not.toBeNull();
    dialog.querySelector<HTMLButtonElement>(".p2d-dialog-cancel")?.click();
    await result;
  });
});
// 時間を測るための一時的な行
