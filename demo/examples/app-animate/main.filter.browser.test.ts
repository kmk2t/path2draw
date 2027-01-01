import { animate } from "path2draw/animate";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { frames, setup as mount } from "../../testing/app-main-mount.ts";
import { shapeOf } from "../../testing/shapes.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

const box = (id: string, x: number) => ({
  id,
  d: `M${x} 100H${x + 100}V200H${x}Z`,
  style: { fillStyle: "#ffd43b" },
});

const GLITCH = { type: "glitch", amount: 12, duration: 2, repeat: "loop" } as const;
const MOSAIC = { type: "mosaic", amount: 32, to: "in", duration: 1.5 } as const;

async function setup(width = 1000, height = 600) {
  await page.viewport(width, height);
  later(() => void page.viewport(1280, 800));
  const mounted = mount({ tool: "select", animate }, width, height);
  const { app, root } = mounted;
  const { drawing } = app;
  drawing.update([box("a", 100), box("b", 250)]);
  const filter = () =>
    root.querySelector<HTMLDetailsElement>('.p2d-inspector details[data-section="filter"]')!;
  const kind = () => filter().querySelector("select")!;
  const field = (key: string) =>
    filter().querySelector<HTMLInputElement>(`input[id$="-filter-${key}"]`)!;
  const to = () => filter().querySelector<HTMLSelectElement>('[id$="-filter-to"]')!;
  const button = (name: string) =>
    [...filter().querySelectorAll("button")].find((b) => b.textContent === name)!;
  const select = async (...ids: string[]) => {
    drawing.select(ids);
    await frames();
    const motion = '.p2d-selection > button[aria-label="Motion"]';
    root.querySelector<HTMLButtonElement>(motion)!.click();
    await frames();
    const tab = [...root.querySelectorAll<HTMLElement>(".p2d-settings-tab")]
      .filter((e) => e.checkVisibility())
      .find((e) => e.textContent === "Filter");
    if (tab) tab.click();
    else filter().querySelector("summary")!.click();
  };
  const ofA = () => shapeOf(drawing, "a")?.filter;
  return { root, drawing, filter, kind, field, to, button, select, ofA };
}

describe("the filter of a shape in the drawing app", () => {
  it("is chosen, set and taken away, each in one undo step", async () => {
    const { root, drawing, kind, field, to, button, select, ofA } = await setup();
    await select("a");
    expect(button("Preview").checkVisibility()).toBe(false);
    await userEvent.selectOptions(kind(), "mosaic");
    expect(ofA()).toEqual([MOSAIC]);
    expect(field("amount").value).toBe("32");
    expect(field("stay").checkVisibility()).toBe(false);
    expect(await axeViolations(root)).toEqual([]);

    await userEvent.fill(field("amount"), "20");
    await userEvent.keyboard("{Enter}");
    await userEvent.selectOptions(to(), "in-out");
    expect(ofA()).toEqual([{ ...MOSAIC, amount: 20, to: "in-out" }]);
    expect(field("stay").value).toBe("1");

    // Every kind has the same fields, so they stay
    await userEvent.selectOptions(kind(), "glitch");
    expect(ofA()).toEqual([{ ...MOSAIC, type: "glitch", amount: 20, to: "in-out" }]);
    await userEvent.selectOptions(to(), "");
    expect(ofA()).toEqual([{ type: "glitch", amount: 20, duration: 1.5 }]);
    expect(root.querySelector('[id$="-filter-easing"]')?.checkVisibility()).toBe(false);

    await userEvent.click(button("Remove filter"));
    expect(ofA()).toBeUndefined();
    expect(document.activeElement).toBe(kind());
    drawing.undo();
    expect(ofA()).toEqual([{ type: "glitch", amount: 20, duration: 1.5 }]);
  });

  it("keeps the other filters that the shape has from code", async () => {
    const { drawing, kind, select, button, ofA } = await setup();
    drawing.update([{ id: "a", filter: [MOSAIC, GLITCH] }]);
    await select("a");
    expect(kind().value).toBe("mosaic");
    await userEvent.click(button("Remove filter"));
    expect(ofA()).toEqual([GLITCH]);
    expect(kind().value).toBe("glitch");
  });

  it("is given to a group that is selected whole, and previewed", async () => {
    const { root, drawing, kind, button, select } = await setup();
    const group = drawing.group(["a", "b"])!;
    await select("a", "b");
    await userEvent.selectOptions(kind(), "glitch");
    for (const shape of drawing.shapes) {
      expect(shape.groupFilters).toEqual({ [group]: [GLITCH] });
      expect(shape.filter).toBeUndefined();
    }
    drawing.update([{ id: group, filter: [{ type: "glitch", duration: 0.2 }] }]);
    await frames();
    const states: (string | undefined)[] = [];
    const observer = new MutationObserver(() => states.push(root.dataset.p2dMotion));
    observer.observe(root, { attributeFilter: ["data-p2d-motion"] });
    later(() => observer.disconnect());
    await userEvent.click(button("Preview"));
    await eventually(() => expect(states).toEqual(["preview", undefined]));
  });

  it("has a tab of its own in the settings of a phone", async () => {
    const { root, drawing, filter, kind, select } = await setup(390, 844);
    await select("a");
    expect(filter().querySelector("summary")!.checkVisibility()).toBe(false);
    expect(root.querySelector('[data-section="motion"]')!.checkVisibility()).toBe(false);
    expect(kind().checkVisibility()).toBe(true);
    await userEvent.selectOptions(kind(), "glitch");
    expect(shapeOf(drawing, "a")?.filter).toEqual([GLITCH]);
  });
});
// 時間を測るための一時的な行
