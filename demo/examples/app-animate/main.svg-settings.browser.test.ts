import { animate, toAnimatedSVG } from "path2draw/animate";
import type { DrawingAppOptions, ExportedFile } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { setup as setupInspector } from "../../testing/app-inspector-fields.ts";
import { theme } from "../../testing/app-layers-mount.ts";
import { exportAs, saveSvgButton } from "../../testing/app-pages.ts";
import { axeViolations } from "../../testing/ui.ts";
import { eventually, until } from "../../testing/wait.ts";

const MOVE = { type: "move", x: 30, y: 0, duration: 0.5 } as const;

function setup(options: DrawingAppOptions = {}) {
  const files: ExportedFile[] = [];
  const parts = setupInspector({
    animate,
    onExport: (file) => void files.push(file),
    ...options,
  });
  const { root, drawing, rect } = parts;
  const panel = root.querySelector(".p2d-svg-panel") as HTMLElement;
  const isOpen = () => panel.matches(":popover-open");
  const trigger = root.querySelector(".p2d-export > button") as HTMLButtonElement;
  const open = async () => {
    await userEvent.click(trigger);
    await userEvent.click(root.querySelector('.p2d-export-menu button[value="svg"]') as Element);
    await eventually(() => expect(panel.contains(document.activeElement)).toBe(true));
  };
  const row = (name: string) =>
    [...panel.querySelectorAll<HTMLElement>("[role=radiogroup]")].find(
      (each) => each.firstElementChild?.textContent === name,
    ) as HTMLElement;
  const choose = async (name: string, choice: string) => {
    const label = [...row(name).querySelectorAll("label")].find((l) => l.textContent === choice);
    await userEvent.click(label as HTMLElement);
  };
  const chosen = () =>
    [...panel.querySelectorAll<HTMLInputElement>("input:checked")]
      .filter((radio) => radio.checkVisibility())
      .map((radio) => radio.labels?.[0]?.textContent);
  const save = async () => {
    const count = files.length;
    await userEvent.click(saveSvgButton(panel));
    await until(() => files.length > count);
    return (files.at(-1) as ExportedFile).blob.text();
  };
  const shown = async () => {
    const src = (panel.querySelector("img") as HTMLImageElement).src;
    return (await fetch(src)).text();
  };
  const move = () => drawing.update([{ id: rect, motion: MOVE }]);
  return { ...parts, files, panel, isOpen, trigger, open, row, choose, chosen, save, shown, move };
}

describe("the panel of Save as SVG", () => {
  it("saves the drawing as it is when nothing is changed", async () => {
    const { open, move, chosen, save, drawing, isOpen } = setup();
    move();
    await open();
    expect(chosen()).toEqual(["As set", "Light", "Shown"]);
    expect(await save()).toBe(toAnimatedSVG(drawing, { precision: 2 }));
    expect(isOpen()).toBe(false);
  });

  it("saves what is chosen, shows that very file, and keeps the choices", async () => {
    const { open, move, choose, chosen, save, shown, drawing } = setup();
    move();
    await open();
    await choose("Motion", "Repeat");
    await choose("Colors", "Auto");
    await choose("Background", "None");
    const wanted = toAnimatedSVG(drawing, {
      precision: 2,
      loop: true,
      theme: "auto",
      background: false,
    });
    expect(await shown()).toBe(wanted);
    expect(await save()).toBe(wanted);
    await open();
    expect(chosen()).toEqual(["Repeat", "Auto", "None"]);
    await choose("Motion", "None");
    await choose("Colors", "Dark");
    expect(await save()).toBe(drawing.toSVG({ precision: 2, theme: "dark", background: false }));
  });

  it("asks about the motion only when something moves, and about the background only when there is one", async () => {
    const still = setup();
    await still.open();
    expect(still.row("Motion").checkVisibility()).toBe(false);
    expect(still.row("Background").checkVisibility()).toBe(true);
    still.move();
    await eventually(() => expect(still.row("Motion").checkVisibility()).toBe(true));
    await userEvent.keyboard("{Escape}");

    const canvas = document.createElement("canvas");
    const clear = setup({ animate: undefined, backgroundImage: canvas });
    await clear.open();
    expect(clear.chosen()).toEqual(["Light"]);
  });

  it("starts with Dark for a drawing on a dark background, and saves it as drawn", async () => {
    const { open, chosen, choose, save, drawing } = setup({ background: "#15171a" });
    await open();
    expect(chosen()).toEqual(["Dark", "Shown"]);
    expect(await save()).toBe(drawing.toSVG({ precision: 2 }));
    await open();
    await choose("Colors", "Light");
    expect(await save()).toBe(drawing.toSVG({ precision: 2, theme: "light" }));
  });

  it("works with the keyboard alone: arrows choose, Escape closes it and gives the focus back", async () => {
    const { panel, trigger, chosen, isOpen, files, root } = setup();
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    const item = root.querySelector('.p2d-export-menu button[value="svg"]') as HTMLButtonElement;
    await eventually(() => expect(item.checkVisibility()).toBe(true));
    item.focus();
    await userEvent.keyboard("{Enter}");
    await eventually(() => expect(panel.contains(document.activeElement)).toBe(true));
    await userEvent.keyboard("{ArrowRight}");
    expect(chosen()).toEqual(["Dark", "Shown"]);
    await userEvent.keyboard("{Escape}");
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger);
    expect(files).toEqual([]);
  });

  it("closes on a press outside, and takes the preview away", async () => {
    const { panel, open, isOpen, canvas } = setup();
    await open();
    await userEvent.click(canvas);
    await eventually(() => expect(isOpen()).toBe(false));
    await eventually(() => expect(panel.querySelector("img")?.hasAttribute("src")).toBe(false));
  });

  it("cannot save once the drawing is empty", async () => {
    const { drawing, open, panel } = setup();
    await open();
    drawing.remove(drawing.shapes.map(({ id }) => id));
    expect(saveSvgButton(panel).disabled).toBe(true);
  });

  it("is what a Save button with SVG alone opens", async () => {
    const { trigger, isOpen, save, drawing } = setup({ export: ["svg"] });
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    await userEvent.click(trigger);
    expect(isOpen()).toBe(true);
    expect(await save()).toBe(drawing.toSVG({ precision: 2 }));
  });

  it.each(["light", "dark"] as const)("has no problems that axe-core finds, %s", async (name) => {
    const { container, open, move, panel } = setup({ theme: name });
    theme(container, name);
    move();
    await open();
    expect(await axeViolations(panel)).toEqual([]);
  });
});

describe("Save as SVG in an app without animate", () => {
  it("asks about the colors and the background", async () => {
    const { root, files, move, drawing } = setup({ animate: undefined });
    move();
    await exportAs(root, "svg");
    await until(() => files.length === 1);
    expect(await files[0]?.blob.text()).toBe(drawing.toSVG({ precision: 2 }));
  });
});
// 時間を測るための一時的な行
