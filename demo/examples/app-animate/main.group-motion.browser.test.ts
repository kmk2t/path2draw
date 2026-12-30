import type { ShapeMotion } from "path2draw";
import { animate } from "path2draw/animate";
import { type DrawingAppOptions, type ExportedFile, openDrawingAppDialog } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { page, server, userEvent } from "vitest/browser";
import { frames, setup as mount } from "../../testing/app-main-mount.ts";
import { exportAs } from "../../testing/app-pages.ts";
import { convertApp } from "../../testing/convert-mount.ts";
import { shapeOf } from "../../testing/shapes.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import { eventually, until } from "../../testing/wait.ts";

const SIZES = {
  wide: [1000, 600],
  phone: [390, 844],
} as const;

const SPIN: ShapeMotion = { type: "rotate", turns: 1, duration: 1 };
const BLINK: ShapeMotion = { type: "blink", duration: 0.2 };

const box = (id: string, x: number, groups: string[] = []) => ({
  id,
  d: `M${x} 100H${x + 100}V200H${x}Z`,
  style: { fillStyle: "#ffd43b" },
  groups,
});
const PAIR = [box("a", 100, ["g"]), box("b", 250, ["g"])];

function partsIn(root: HTMLElement) {
  const inBar = (name: string) =>
    root.querySelector<HTMLButtonElement>(`.p2d-selection > button[aria-label="${name}"]`);
  const motion = () =>
    root.querySelector<HTMLDetailsElement>('.p2d-inspector details[data-section="motion"]')!;
  const kind = () => motion().querySelector("select")!;
  const action = (name: string) =>
    [...motion().querySelectorAll("button")].find((b) => b.textContent === name)!;
  return { inBar, motion, kind, action };
}

async function setup(size: keyof typeof SIZES, options: DrawingAppOptions = {}, shapes = PAIR) {
  const [width, height] = SIZES[size];
  await page.viewport(width, height);
  later(() => void page.viewport(1280, 800));
  const mounted = mount({ tool: "select", animate, ...options }, width, height);
  const { app, root } = mounted;
  const { drawing } = app;
  drawing.update(shapes);
  await frames();
  const parts = partsIn(root);
  const select = async (...ids: string[]) => {
    drawing.select(ids);
    await frames();
  };
  const openMotion = async (...ids: string[]) => {
    await select(...ids);
    await userEvent.click(parts.inBar("Motion")!);
    await frames();
  };
  const groupMotions = () => drawing.shapes.map((shape) => shape.groupMotions);
  return { ...mounted, ...parts, drawing, select, openMotion, groupMotions };
}

describe("the motion of a group in the drawing app", () => {
  it.each(["wide", "phone"] as const)(
    "is given and previewed with the mouse, and saved in the SVG (%s)",
    async (size) => {
      const files: ExportedFile[] = [];
      const onExport = (file: ExportedFile) => void files.push(file);
      const { drawing, root, part, inBar, kind, action, select } = await setup(size, { onExport }, [
        box("a", 100),
        box("b", 250),
      ]);
      await select("a", "b");
      expect(inBar("Motion")?.checkVisibility()).toBe(false);
      await userEvent.click(inBar("Group")!);
      const group = drawing.shapes[0]?.groups?.[0] ?? "";
      await userEvent.click(inBar("Motion")!);
      await frames();
      expect(document.activeElement).toBe(kind());
      await userEvent.selectOptions(kind(), "rotate");
      for (const shape of drawing.shapes) {
        expect(shape.groupMotions).toEqual({ [group]: SPIN });
        expect(shape.motion).toBeUndefined();
      }
      expect(await axeViolations(root)).toEqual([]);

      drawing.update([{ id: group, motion: { ...SPIN, duration: 0.2 } }]);
      const states: (string | undefined)[] = [];
      const observer = new MutationObserver(() => states.push(root.dataset.p2dMotion));
      observer.observe(root, { attributeFilter: ["data-p2d-motion"] });
      later(() => observer.disconnect());
      await userEvent.click(action("Preview"));
      await eventually(() => expect(states).toEqual(["preview", undefined]));

      part(".p2d-layers-close")?.click();
      await frames();
      await exportAs(root, "svg");
      await until(() => files.length === 1);
      const svg = await files[0]?.blob.text();
      expect(svg).toContain(
        "@keyframes p2d-group-motion-1{from{transform:translate(225px,150px) rotate(0turn) translate(-225px,-150px)}",
      );
      expect(svg?.match(/<g style="animation:p2d-group-motion-1 /g)).toHaveLength(1);
    },
  );

  it("is drawn one by one or together, a choice that only a group has", async () => {
    const { root, motion, kind, openMotion, groupMotions, drawing } = await setup("wide");
    const order = () => motion().querySelector<HTMLElement>('[aria-labelledby$="-motion-order"]')!;
    const choice = (value: string) =>
      order().querySelector<HTMLInputElement>(`input[value="${value}"]`)!;
    await openMotion("a", "b");
    expect(order().checkVisibility()).toBe(false);
    await userEvent.selectOptions(kind(), "draw");
    expect(order().checkVisibility()).toBe(true);
    expect(choice("sequence").checked).toBe(true);
    await userEvent.click(choice("together").closest("label")!);
    const together = { g: { type: "draw", order: "together", duration: 2 } };
    expect(groupMotions()).toEqual([together, together]);
    expect(choice("together").checked).toBe(true);
    expect(await axeViolations(root)).toEqual([]);
    drawing.undo();
    expect(choice("sequence").checked).toBe(true);
    drawing.update([{ id: "a", motion: { type: "draw", duration: 2 } }]);
    drawing.update([{ id: "g", motion: null }]);
    drawing.select(["a"]);
    await frames();
    expect(kind().value).toBe("draw");
    expect(order().checkVisibility()).toBe(false);
  });

  it.each(["wide", "phone"] as const)(
    "is given and previewed with the keyboard alone (%s)",
    async (size) => {
      const { drawing, root, inBar, kind, action, select, groupMotions } = await setup(size);
      await select("a", "b");
      inBar("Motion")!.focus();
      await userEvent.keyboard("{Enter}");
      await eventually(() => expect(document.activeElement).toBe(kind()));
      await userEvent.keyboard("b");
      const blink = { g: { type: "blink", duration: 1 } };
      await eventually(() => expect(groupMotions()).toEqual([blink, blink]));
      drawing.update([{ id: "g", motion: { type: "blink", duration: 30 } }]);
      await frames();
      // Tab passes buttons by in Safari
      if (server.browser === "webkit") action("Preview").focus();
      for (let i = 0; i < 12 && document.activeElement !== action("Preview"); i++) {
        await userEvent.tab();
      }
      expect(document.activeElement).toBe(action("Preview"));
      await userEvent.keyboard("{Enter}");
      expect(root.dataset.p2dMotion).toBe("preview");
      await userEvent.keyboard("{Escape}{Escape}");
      await frames();
      expect(document.activeElement).toBe(inBar("Motion"));
    },
  );

  it("is given, changed and removed in one step of Undo each, and leaves the motions of the shapes", async () => {
    const { drawing, motion, kind, action, openMotion, groupMotions } = await setup("wide");
    drawing.update([{ id: "a", motion: BLINK }]);
    await openMotion("a", "b");
    expect(kind().value).toBe("");
    await userEvent.selectOptions(kind(), "rotate");
    await userEvent.click(motion().querySelector('label:has(input[value="loop"])')!);
    const loop = { ...SPIN, repeat: "loop" };
    expect(groupMotions()).toEqual([{ g: loop }, { g: loop }]);
    await userEvent.click(action("Remove"));
    expect(document.activeElement).toBe(kind());
    expect(groupMotions()).toEqual([undefined, undefined]);
    expect(shapeOf(drawing, "a")?.motion).toEqual(BLINK);
    for (const [before, shown] of [
      [{ g: loop }, "rotate"],
      [{ g: SPIN }, "rotate"],
      [undefined, ""],
    ] as const) {
      drawing.undo();
      await frames();
      expect(groupMotions()).toEqual([before, before]);
      expect(kind().value).toBe(shown);
    }
  });

  it("goes away with Ungroup and comes back with Undo", async () => {
    const { drawing, inBar, select, groupMotions } = await setup("wide");
    drawing.update([{ id: "g", motion: SPIN }]);
    await select("a", "b");
    await userEvent.click(inBar("Ungroup")!);
    expect(groupMotions()).toEqual([undefined, undefined]);
    await frames();
    expect(inBar("Motion")?.checkVisibility()).toBe(false);
    drawing.undo();
    expect(groupMotions()).toEqual([{ g: SPIN }, { g: SPIN }]);
  });

  it("is not that of one shape of the group, which has its own", async () => {
    const { drawing, kind, openMotion, groupMotions } = await setup("phone");
    drawing.update([{ id: "g", motion: SPIN }]);
    await openMotion("a");
    expect(kind().value).toBe("");
    await userEvent.selectOptions(kind(), "fade");
    expect(shapeOf(drawing, "a")?.motion?.type).toBe("fade");
    expect(shapeOf(drawing, "b")?.motion).toBeUndefined();
    expect(groupMotions()).toEqual([{ g: SPIN }, { g: SPIN }]);
  });

  it("can be removed when one shape is left, which then shows its own", async () => {
    const { drawing, kind, action, openMotion } = await setup("phone");
    drawing.update([
      { id: "g", motion: SPIN },
      { id: "a", motion: BLINK },
    ]);
    drawing.remove(["b"]);
    await openMotion("a");
    expect(kind().value).toBe("rotate");
    await userEvent.click(action("Remove"));
    await frames();
    expect(shapeOf(drawing, "a")).not.toHaveProperty("groupMotions");
    expect(kind().value).toBe("blink");
    await userEvent.selectOptions(kind(), "scale");
    expect(shapeOf(drawing, "a")?.motion?.type).toBe("scale");
  });

  it("is not there for a group and a shape beside it", async () => {
    const { inBar, motion, select } = await setup("wide", {}, [...PAIR, box("c", 400)]);
    await select("a", "b", "c");
    expect(inBar("Group")?.checkVisibility()).toBe(true);
    expect(inBar("Motion")?.checkVisibility()).toBe(false);
    expect(motion().hidden).toBe(true);
    await select("a", "b");
    expect(inBar("Motion")?.checkVisibility()).toBe(true);
    expect(motion().hidden).toBe(false);
  });

  it("moves an image that was converted to shapes as one", async () => {
    const { drawing, root, open, convert } = await convertApp({ animate });
    const { inBar, kind } = partsIn(root);
    await open();
    convert.click();
    await frames();
    expect(drawing.shapes.length).toBeGreaterThan(1);
    await userEvent.click(inBar("Motion")!);
    await userEvent.selectOptions(kind(), "rotate");
    for (const shape of drawing.shapes) {
      expect(shape.groupMotions).toEqual({ [shape.groups?.[0] as string]: SPIN });
    }
  });

  it("is there in the dialog too, and in its SVG", async () => {
    const data = {
      schema: 2 as const,
      width: 800,
      height: 600,
      shapes: Object.fromEntries(
        PAIR.map((shape, i) => [shape.id, { ...shape, type: "path" as const, z: `${i}V` }]),
      ),
    };
    const result = openDrawingAppDialog({ animate, data, tool: "select" });
    const dialog = await eventually(() => {
      const found = document.querySelector<HTMLDialogElement>("dialog.p2d-dialog");
      if (!found?.querySelector(".p2d-app-canvas")) throw new Error("the dialog is not open yet");
      return found;
    });
    const { inBar, kind } = partsIn(dialog);
    dialog.querySelector<HTMLElement>(".p2d-app-canvas")!.focus();
    await userEvent.keyboard("{Control>}a{/Control}");
    await until(() => !!inBar("Motion")?.checkVisibility());
    await userEvent.click(inBar("Motion")!);
    await userEvent.selectOptions(kind(), "rotate");
    dialog.querySelector<HTMLButtonElement>(".p2d-dialog-done")!.click();
    expect((await result)?.svg).toContain("p2d-group-motion-1");
  });
});
