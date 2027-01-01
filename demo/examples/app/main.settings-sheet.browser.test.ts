import { animate } from "path2draw/animate";
import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { page, server, userEvent } from "vitest/browser";
import { frames, setup as mount } from "../../testing/app-main-mount.ts";
import { solidSrc } from "../../testing/pictures.ts";
import { shapeOf } from "../../testing/shapes.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

const SIZES = {
  phone: [390, 844],
  sideways: [844, 390],
  small: [320, 640],
} as const;
type Size = keyof typeof SIZES;
const PAPER = { width: 390, height: 800 };

const SHAPES = [
  { id: "box", d: "M40 100H140V200H40Z", style: { fillStyle: "#ffd43b" } },
  {
    id: "line",
    d: "M160 100L230 200",
    style: { strokeStyle: "#e03131", lineWidth: 5 },
  },
  {
    id: "photo",
    d: "M0 0H80V60H0Z",
    image: { src: solidSrc("#e03131"), width: 80, height: 60 },
    transform: [1, 0, 0, 1, 60, 220] as const,
    style: {},
  },
];

async function setup(size: Size, options: DrawingAppOptions = {}) {
  const [width, height] = SIZES[size];
  await page.viewport(width, height);
  later(() => void page.viewport(1280, 800));
  const mounted = mount({ tool: "select", animate, ...options }, width, height);
  // 44px targets, as on a phone; the browsers of the tests have a mouse
  mounted.root.style.setProperty("--p2d-target", "44px");
  const { app, root } = mounted;
  const { drawing } = app;
  drawing.update(SHAPES);
  await frames();
  const all = <T extends HTMLElement>(selector: string) => [...root.querySelectorAll<T>(selector)];
  const seen = <T extends HTMLElement>(selector: string) =>
    all<T>(selector).filter((e) => e.checkVisibility());
  const barButton = (name: string) =>
    all<HTMLButtonElement>(`.p2d-selection > button`).find(
      (b) => b.getAttribute("aria-label") === name,
    )!;
  const tabs = () => seen(".p2d-settings-tab");
  const tab = (name: string) => tabs().find((t) => t.textContent === name)!;
  const section = (name: string) => root.querySelector<HTMLElement>(`[data-section="${name}"]`)!;
  const openFromTheBar = async (name: string, ...ids: string[]) => {
    drawing.select(ids);
    await frames();
    const button = barButton(name);
    button.click();
    await frames();
    return button;
  };
  const openTheList = async () => {
    mounted.toggle().click();
    await frames();
  };
  const settingsRow = () => seen<HTMLButtonElement>(".p2d-open-settings")[0];
  const close = () => seen<HTMLButtonElement>(".p2d-layers-close")[0]!;
  return {
    ...mounted,
    drawing,
    seen,
    barButton,
    tabs,
    tab,
    section,
    openFromTheBar,
    openTheList,
    settingsRow,
    close,
  };
}

type Mounted = Awaited<ReturnType<typeof setup>>;

const names = (elements: Element[]) => elements.map((e) => e.textContent);

function frameOf({ canvas, drawing }: Mounted) {
  const box = canvas.getBoundingClientRect();
  const from = drawing.pointOf({ clientX: box.left, clientY: box.top });
  const to = drawing.pointOf({ clientX: box.right, clientY: box.bottom });
  const perUnit = box.width / (to.x - from.x);
  const { bounds } = drawing.selection;
  if (!bounds) throw new Error("nothing is selected");
  const left = box.left + (bounds.x - from.x) * perUnit;
  const top = box.top + (bounds.y - from.y) * perUnit;
  return {
    left,
    top,
    right: left + bounds.width * perUnit,
    bottom: top + bounds.height * perUnit,
  };
}

function isInSight(element: Element): boolean {
  const { left, top, width, height } = element.getBoundingClientRect();
  return [top + 2, top + height - 2].every((y) => {
    const hit = document.elementFromPoint(left + width / 2, y);
    return !!hit && element.contains(hit);
  });
}

describe("the settings sheet", () => {
  for (const size of ["phone", "sideways"] as const) {
    it(`shows only the motion with its first field focused, ${size}`, async () => {
      const t = await setup(size);
      await t.openFromTheBar("Motion", "box");
      const kind = t.section("motion").querySelector("select")!;
      expect(document.activeElement).toBe(kind);
      expect(t.section("motion").checkVisibility()).toBe(true);
      expect(t.seen(".p2d-layer-row")).toEqual([]);
      expect(t.seen(".p2d-inspector summary")).toEqual([]);
      for (const other of ["style", "effects", "filter", "geometry", "path"]) {
        expect(t.section(other).checkVisibility()).toBe(false);
      }
      expect(names(t.tabs())).toEqual(["Style", "Effects", "Motion", "Filter", "Position"]);
      expect(t.tab("Motion").getAttribute("aria-selected")).toBe("true");
      expect(t.toggle().getAttribute("aria-expanded")).toBe("false");
    });

    it(`shows only the effects, and goes to the settings beside them with the arrow keys, ${size}`, async () => {
      const t = await setup(size);
      await t.openFromTheBar("Effects", "box");
      expect(document.activeElement).toBe(t.section("effects").querySelector("input"));
      expect(t.section("motion").checkVisibility()).toBe(false);
      t.tab("Effects").focus();
      await userEvent.keyboard("{ArrowRight}");
      expect(document.activeElement).toBe(t.tab("Motion"));
      expect(t.section("motion").checkVisibility()).toBe(true);
      expect(t.section("effects").checkVisibility()).toBe(false);
      await userEvent.keyboard("{End}");
      expect(document.activeElement).toBe(t.tab("Position"));
      const x = t.section("geometry").querySelector<HTMLInputElement>("input")!;
      expect(x.checkVisibility()).toBe(true);
      x.focus();
      x.select();
      await userEvent.keyboard("55{Enter}");
      expect(t.drawing.selection.bounds?.x).toBeCloseTo(55);
      t.tab("Position").focus();
      await userEvent.keyboard("{ArrowRight}");
      expect(document.activeElement).toBe(t.tab("Style"));
      await userEvent.keyboard("{ArrowLeft}{Home}");
      expect(document.activeElement).toBe(t.tab("Style"));
    });

    it(`goes to another setting with a press and changes it, ${size}`, async () => {
      const t = await setup(size);
      await t.openFromTheBar("Effects", "box");
      await userEvent.click(t.tab("Motion"));
      await userEvent.selectOptions(t.section("motion").querySelector("select")!, "blink");
      expect(shapeOf(t.drawing, "box")?.motion?.type).toBe("blink");
    });

    it(`has no settings in the sheet of layers, only the button that opens them, ${size}`, async () => {
      const t = await setup(size);
      await t.openTheList();
      expect(t.settingsRow()).toBeUndefined();
      t.drawing.select(["box"]);
      await frames();
      expect(t.seen(".p2d-inspector, .p2d-settings-tab")).toEqual([]);
      expect(t.seen(".p2d-layer-row")).toHaveLength(3);
      expect(t.toggle().getAttribute("aria-expanded")).toBe("true");
      await userEvent.click(t.settingsRow()!);
      expect(document.activeElement).toBe(t.tab("Style"));
      expect(t.section("style").checkVisibility()).toBe(true);
      expect(t.seen(".p2d-layer-row")).toEqual([]);
      expect(t.toggle().getAttribute("aria-expanded")).toBe("false");
      await userEvent.keyboard("{Escape}");
      expect(t.side().checkVisibility()).toBe(false);
      expect(document.activeElement).toBe(t.toggle());
    });

    for (const [kind, options] of [
      ["an infinite canvas", {}],
      ["a tall paper", PAPER],
    ] as const) {
      it(`moves the selected shape clear of the sheet and puts the canvas back, on ${kind}, ${size}`, async () => {
        const t = await setup(size, options);
        const box = t.canvas.getBoundingClientRect();
        const at = t.drawing.pointOf(
          size === "phone"
            ? { clientX: 200, clientY: box.bottom - 120 }
            : { clientX: box.right - 160, clientY: 200 },
        );
        const x = options === PAPER && size === "sideways" ? 300 : at.x;
        t.drawing.update([
          { id: "box", d: `M${x} ${at.y}h40v40h-40z`, style: { fillStyle: "#ffd43b" } },
        ]);
        const start = t.canvas.getBoundingClientRect();
        const before = JSON.stringify(t.drawing);
        const view = { ...t.drawing.view };
        await t.openFromTheBar("Effects", "box");
        const sheet = t.side().getBoundingClientRect();
        const frame = frameOf(t);
        if (size === "phone") {
          expect(frame.bottom).toBeLessThan(sheet.top);
          expect(t.canvas.getBoundingClientRect().bottom).toBeGreaterThanOrEqual(sheet.top - 1);
          expect(t.canvas.getBoundingClientRect().top).toBeLessThan(start.top);
        } else {
          expect(frame.right).toBeLessThan(sheet.left);
        }
        await userEvent.keyboard("{Escape}");
        await frames();
        expect(t.canvas.getBoundingClientRect()).toEqual(start);
        expect(t.canvas.style.translate).toBe("");
        expect(t.canvas.style.clipPath).toBe("");
        expect(JSON.stringify(t.drawing)).toBe(before);
        expect({ ...t.drawing.view }).toEqual(view);
        t.drawing.undo();
        expect(shapeOf(t.drawing, "box")?.d).toBe(SHAPES[0]!.d);
      });
    }

    for (const [how, close] of [
      ["Escape", () => userEvent.keyboard("{Escape}")],
      ["the close button", (t: Mounted) => userEvent.click(t.close())],
      [
        "a press on the drawing",
        (t: Mounted) => userEvent.click(t.part(".p2d-app-scrim")!, { position: { x: 100, y: 90 } }),
      ],
    ] as const) {
      it(`closes with ${how} and gives the focus back, ${size}`, async () => {
        const t = await setup(size);
        const button = await t.openFromTheBar("Motion", "box");
        expect(t.part(".p2d-app-stage")!.hasAttribute("inert")).toBe(true);
        expect(t.part(".p2d-selection")!.checkVisibility()).toBe(false);
        await close(t);
        await frames();
        expect(t.side().checkVisibility()).toBe(false);
        expect(t.part(".p2d-app-stage")!.hasAttribute("inert")).toBe(false);
        expect(button.checkVisibility()).toBe(true);
        expect(document.activeElement).toBe(button);
        expect(t.drawing.selection.ids).toEqual(["box"]);
      });
    }
  }

  it("shows the whole motion without a scroll on a phone, with a clear drawing above", async () => {
    const t = await setup("phone", { lang: "ja" });
    t.drawing.update([{ id: "box", motion: { type: "move", x: 80, y: 0, duration: 1.5 } }]);
    await t.openFromTheBar("動き", "box");
    const actions = t.seen('[data-section="motion"] .p2d-inspector-actions button');
    expect(names(actions)).toEqual(["試しに再生", "動きを外す"]);
    expect(actions.every(isInSight)).toBe(true);
    expect(getComputedStyle(t.part(".p2d-app-scrim")!).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  });

  it("is a dialog named by what is selected, and Tab goes round in it", async () => {
    const t = await setup("phone");
    await t.openFromTheBar("Effects", "box");
    const side = t.side();
    expect(side.getAttribute("role")).toBe("dialog");
    const title = () => document.getElementById(side.getAttribute("aria-labelledby")!);
    expect(title()?.textContent).toBe("Shape");
    const panel = side.querySelector('[role="tabpanel"]')!;
    expect(panel.getAttribute("aria-labelledby")).toBe(t.tab("Effects").id);
    t.tab("Effects").focus();
    // Tab passes buttons by in Safari
    if (server.browser !== "webkit") {
      await userEvent.tab({ shift: true });
      expect(panel.contains(document.activeElement)).toBe(true);
      await userEvent.tab();
      expect(document.activeElement).toBe(t.tab("Effects"));
      await userEvent.tab();
      expect(document.activeElement).toBe(t.close());
    }
  });

  it("has the same tabs for one shape and for several", async () => {
    const t = await setup("phone");
    await t.openFromTheBar("Effects", "box", "line", "photo");
    const all = ["Style", "Effects", "Motion", "Filter", "Position"];
    expect(names(t.tabs())).toEqual(all);
    t.drawing.select(["box"]);
    await frames();
    expect(names(t.tabs())).toEqual(all);
  });

  it("keeps the tab when more shapes are selected, and closes when nothing is selected", async () => {
    const t = await setup("phone");
    await t.openFromTheBar("Motion", "box");
    t.drawing.select(["box", "line", "photo"]);
    await frames();
    expect(t.tab("Motion").getAttribute("aria-selected")).toBe("true");
    expect(t.section("motion").checkVisibility()).toBe(true);
    t.drawing.select([]);
    await frames();
    expect(t.side().checkVisibility()).toBe(false);
    expect(document.activeElement).toBe(t.toggle());
  });

  it("turns into the column with the list and every setting when the app grows wide", async () => {
    const t = await setup("phone");
    await t.openFromTheBar("Effects", "box");
    await page.viewport(1000, 844);
    t.container.style.width = "1000px";
    await eventually(() => expect(t.side().hasAttribute("role")).toBe(false));
    expect(t.seen(".p2d-layer-row")).toHaveLength(3);
    for (const name of ["style", "effects", "motion", "geometry", "path"]) {
      expect(t.section(name).checkVisibility()).toBe(true);
    }
    expect(t.seen('[role="tab"], [role="tabpanel"], .p2d-open-settings')).toEqual([]);
    expect(t.toggle().getAttribute("aria-expanded")).toBe("true");
    expect(t.canvas.style.translate).toBe("");
    expect(t.part(".p2d-selection")!.checkVisibility()).toBe(true);
  });

  it("opens Style from the Color button of the bar", async () => {
    const t = await setup("phone");
    t.drawing.select(["box"]);
    await frames();
    t.barButton("Color").click();
    await frames();
    expect(t.tab("Style").getAttribute("aria-selected")).toBe("true");
    expect(t.part(".p2d-inspector")!.contains(document.activeElement)).toBe(true);
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).toBe(t.barButton("Color"));
  });

  it("puts the canvas back while a preview plays", async () => {
    const t = await setup("phone");
    const y = t.drawing.pointOf({ clientX: 0, clientY: 700 }).y;
    t.drawing.update([
      { id: "box", d: `M40 ${y}h40v40h-40z`, motion: { type: "blink", duration: 5 } },
    ]);
    await t.openFromTheBar("Motion", "box");
    const shifted = t.canvas.style.translate;
    expect(shifted).not.toBe("");
    t.section("motion").querySelector<HTMLButtonElement>(".p2d-inspector-actions button")!.click();
    expect(t.root.dataset.p2dMotion).toBe("preview");
    expect(t.canvas.style.translate).toBe("");
    await userEvent.keyboard("{Escape}");
    expect(t.canvas.style.translate).toBe(shifted);
    expect(t.side().checkVisibility()).toBe(true);
  });

  it("has no Motion without animate", async () => {
    const t = await setup("phone", { animate: undefined });
    await t.openFromTheBar("Effects", "box");
    expect(names(t.tabs())).toEqual(["Style", "Effects", "Position"]);
  });

  it("has no way to the settings with inspector: false, and no list with layers: false", async () => {
    const t = await setup("phone", { inspector: false });
    t.drawing.select(["box"]);
    await t.openTheList();
    expect(t.seen(".p2d-layer-row")).toHaveLength(3);
    expect(t.settingsRow()).toBeUndefined();
    const without = await setup("phone", { layers: false });
    without.drawing.select(["box"]);
    await frames();
    expect(without.part(".p2d-app-side")).toBeNull();
    expect(without.barButton("Effects")).toBeUndefined();
  });

  it("opens the settings from the list in an app without a tool that selects", async () => {
    const t = await setup("phone", { tools: ["pen"], tool: "pen" });
    await t.openTheList();
    await userEvent.click(t.seen(".p2d-layer-name")[0]!);
    await userEvent.click(t.settingsRow()!);
    expect(document.activeElement).toBe(t.tab("Style"));
  });

  for (const lang of ["en", "ja"] as const) {
    it(`fits the tabs and the close button in one row at 320px, ${lang}`, async () => {
      const t = await setup("small", { lang });
      await t.openFromTheBar(lang === "ja" ? "動き" : "Motion", "box");
      const row = [...t.tabs(), t.close()];
      expect(row).toHaveLength(6);
      const boxes = row.map((e) => e.getBoundingClientRect());
      const middles = boxes.map((b) => Math.round(b.top + b.height / 2));
      expect(new Set(middles).size).toBe(1);
      for (const [i, b] of boxes.entries()) {
        expect(b.width).toBeGreaterThanOrEqual(44);
        expect(b.height).toBeGreaterThanOrEqual(44);
        expect(b.left).toBeGreaterThanOrEqual(boxes[i - 1]?.right ?? 0);
        expect(b.right).toBeLessThanOrEqual(320);
      }
      for (const tab of t.tabs()) expect(tab.scrollWidth).toBeLessThanOrEqual(tab.clientWidth);
    });
  }

  // Each theme and each language once: a scan takes long in WebKit
  for (const [theme, lang] of [
    ["light", "en"],
    ["dark", "ja"],
  ] as const) {
    it(`has no axe violation in any tab or in the list, ${theme}, ${lang}`, async () => {
      const t = await setup("phone", { theme, lang });
      await t.openFromTheBar(lang === "ja" ? "効果" : "Effects", "box");
      for (const tab of t.tabs()) {
        tab.click();
        expect(await axeViolations(t.root)).toEqual([]);
      }
      t.close().click();
      await t.openTheList();
      expect(t.settingsRow()).toBeDefined();
      expect(await axeViolations(t.root)).toEqual([]);
    });
  }
});
// 時間を測るための一時的な行
