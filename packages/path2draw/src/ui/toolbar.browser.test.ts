// colocation-ignore: the toolbar sizes its buttons and hides the slots with the app's stylesheet
import "./style.css";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { axeViolations, box, later, setupDrawing } from "../../testing/ui.ts";
// colocation-ignore: the toolbar works on an editor, which needs a real drawing
import { draw } from "../index.ts";
// colocation-ignore: the toolbar shows and sets the tool of a real editor
import { createEditor } from "./editor.ts";
import { mountToolbar } from "./toolbar.ts";
// colocation-ignore: the buttons, the slots and their names come from the real tools
import { allTools, eraser, pen, rect } from "./tools.ts";

function setup(options: Parameters<typeof mountToolbar>[2] = {}, labels?: "ja") {
  const { drawing } = setupDrawing(draw);
  const editor = createEditor(drawing, { tools: allTools(), lang: labels });
  const container = box();
  const toolbar = mountToolbar(container, editor, options);
  later(() => {
    toolbar.destroy();
    editor.destroy();
  });
  const radio = (id: string) =>
    toolbar.element.querySelector<HTMLInputElement>(`input[value="${id}"]`)!;
  const face = (id: string) =>
    toolbar.element.querySelector<HTMLElement>(`[data-tool="${id}"] .p2d-tool-face`)!;
  return { drawing, editor, container, toolbar, radio, face };
}

describe("mountToolbar", () => {
  it("adds one radio button for each tool to the container, in a group named Tool", () => {
    const { container, toolbar, radio } = setup();
    expect(toolbar.element.parentElement).toBe(container);
    expect(toolbar.element.tagName).toBe("FIELDSET");
    expect(toolbar.element.querySelector("legend")?.textContent).toBe("Tool");
    const radios = [...toolbar.element.querySelectorAll<HTMLInputElement>("input[type=radio]")];
    expect(radios.map((r) => r.value)).toEqual([
      "pen",
      "line",
      "rect",
      "roundRect",
      "ellipse",
      "eraser",
      "partEraser",
      "move",
      "edit",
    ]);
    expect(new Set(radios.map((r) => r.name)).size).toBe(1);
    expect(radio("pen").checked).toBe(true);
    expect(radio("pen").labels?.[0]?.textContent).toBe("Pen");
    expect(radio("partEraser").labels?.[0]?.title).toBe("Trim (Shift+E)");
  });

  it("switches the tool of the editor and the drawing when a button is pressed", async () => {
    const { drawing, editor, radio, face } = setup();
    const before = drawing.tool;

    await userEvent.click(face("eraser"));

    expect(editor.tool).toBe("eraser");
    expect(radio("eraser").checked).toBe(true);
    expect(drawing.tool).not.toBe(before);
    expect(drawing.tool).not.toBeNull();
  });

  it("keeps the buttons in reach of the keyboard: the arrow keys switch the tool", async () => {
    const { editor, radio } = setup();
    radio("pen").focus();
    expect(document.activeElement).toBe(radio("pen"));

    await userEvent.keyboard("{ArrowRight}");

    expect(document.activeElement).toBe(radio("line"));
    expect(editor.tool).toBe("line");
  });

  it("follows the editor when the tool changes elsewhere", () => {
    const { editor, radio } = setup();
    editor.setTool("move");
    expect(radio("move").checked).toBe(true);
    expect(radio("pen").checked).toBe(false);
  });

  it("is disabled while the editor is, and the drawing has no tool", async () => {
    const { drawing, editor, toolbar, radio, face } = setup();
    editor.disabled = true;

    expect(drawing.tool).toBeNull();
    expect((toolbar.element as HTMLFieldSetElement).disabled).toBe(true);
    expect(radio("rect").matches(":disabled")).toBe(true);
    await userEvent.click(face("rect"), { force: true });
    expect(editor.tool).toBe("pen");
    expect(drawing.tool).toBeNull();

    editor.disabled = false;
    expect((toolbar.element as HTMLFieldSetElement).disabled).toBe(false);
    expect(drawing.tool).not.toBeNull();
  });

  it("lays out the buttons in a column, and hides the names but keeps them for screen readers", () => {
    const { toolbar, face, radio } = setup({ orientation: "vertical", showLabels: false });
    expect(toolbar.element.dataset.orientation).toBe("vertical");
    const pen = face("pen").getBoundingClientRect();
    const line = face("line").getBoundingClientRect();
    expect(line.top).toBeGreaterThan(pen.top);
    expect(line.left).toBe(pen.left);
    const label = face("pen").querySelector<HTMLElement>(".p2d-tool-label")!;
    expect(label.getBoundingClientRect().width).toBeLessThanOrEqual(1);
    expect(radio("pen").labels?.[0]?.textContent).toBe("Pen");
  });

  it("uses the words of the editor", () => {
    const { toolbar, radio } = setup({}, "ja");
    expect(toolbar.element.querySelector("legend")?.textContent).toBe("道具");
    expect(radio("eraser").labels?.[0]?.textContent).toBe("消しゴム");
  });

  it("puts only the tools of the editor, and gives each toolbar its own radio group", () => {
    const { drawing } = setupDrawing(draw);
    const editor = createEditor(drawing, { tools: [pen(), eraser()] });
    const one = mountToolbar(box(), editor);
    const two = mountToolbar(box(), editor);
    later(() => {
      one.destroy();
      two.destroy();
    });
    const names = [one, two].map((t) => t.element.querySelector("input")?.name);
    expect(names[0]).not.toBe(names[1]);
    expect(one.element.querySelectorAll("input")).toHaveLength(2);
    editor.setTool("eraser");
    for (const t of [one, two]) {
      expect(t.element.querySelector<HTMLInputElement>("input:checked")?.value).toBe("eraser");
    }
  });

  it("takes its element away and stops following the editor on destroy", () => {
    const { editor, container, toolbar } = setup();
    toolbar.destroy();
    expect(container.children).toHaveLength(0);
    editor.setTool("rect");
    expect(toolbar.element.querySelector<HTMLInputElement>("input:checked")?.value).toBe("pen");
  });

  it("has no accessibility problems that axe-core finds, light or dark, enabled or disabled", async () => {
    for (const theme of ["light", "dark"]) {
      const { editor, container } = setup();
      container.dataset.p2dTheme = theme;
      container.style.background = theme === "dark" ? "#15171a" : "#ffffff";
      expect(await axeViolations(container)).toEqual([]);
      editor.disabled = true;
      expect(await axeViolations(container)).toEqual([]);
    }
  });

  it("opens, closes on outside click, and closes on Escape via fallback when Popover API is unavailable", () => {
    const popoverDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "popover");
    const showDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "showPopover");
    try {
      Object.defineProperty(HTMLElement.prototype, "popover", {
        configurable: true,
        get: () => undefined,
      });
      Reflect.deleteProperty(HTMLElement.prototype, "showPopover");

      const { drawing } = setupDrawing(draw);
      const editor = createEditor(drawing, { tools: allTools() });
      const container = box();
      const toolbar = mountToolbar(container, editor);
      later(() => {
        toolbar.destroy();
        editor.destroy();
      });

      const more = toolbar.element.querySelector<HTMLButtonElement>(".p2d-tool-more")!;
      const menu = toolbar.element.querySelector<HTMLElement>(".p2d-tool-menu")!;
      expect(more.getAttribute("aria-expanded")).toBe("false");
      expect(menu.hidden).toBe(true);

      more.click();
      expect(more.getAttribute("aria-expanded")).toBe("true");
      expect(menu.hasAttribute("data-p2d-open")).toBe(true);
      expect(menu.hidden).toBe(false);

      document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      expect(more.getAttribute("aria-expanded")).toBe("false");
      expect(menu.hidden).toBe(true);

      more.click();
      expect(menu.hidden).toBe(false);
      menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(menu.hidden).toBe(true);
      expect(document.activeElement).toBe(more);
    } finally {
      if (popoverDesc) Object.defineProperty(HTMLElement.prototype, "popover", popoverDesc);
      if (showDesc) Object.defineProperty(HTMLElement.prototype, "showPopover", showDesc);
    }
  });
});

function slots(tools = allTools(), labels?: "ja") {
  const { drawing } = setupDrawing(draw);
  const editor = createEditor(drawing, { tools, lang: labels });
  const container = box();
  const toolbar = mountToolbar(container, editor);
  later(() => {
    toolbar.destroy();
    editor.destroy();
  });
  const more = () => toolbar.element.querySelector<HTMLButtonElement>(".p2d-tool-more")!;
  const menu = () => toolbar.element.querySelector<HTMLElement>(".p2d-tool-menu")!;
  const item = (id: string) => menu().querySelector<HTMLButtonElement>(`[value="${id}"]`)!;
  const radio = (id: string) =>
    toolbar.element.querySelector<HTMLInputElement>(`input[value="${id}"]`)!;
  const visible = () =>
    [...toolbar.element.querySelectorAll<HTMLInputElement>("input[type=radio]")]
      .filter((r) => r.checkVisibility())
      .map((r) => r.value);
  return { container, editor, toolbar, more, menu, item, radio, visible };
}

describe("the slot of the shapes in the toolbar", () => {
  it("puts the rectangle, the rounded rectangle and the ellipse in one slot that shows only the first", () => {
    const { toolbar, visible, more, menu } = slots();
    expect(visible()).toEqual(["pen", "line", "rect", "eraser", "move"]);
    const slot = toolbar.element.querySelector(".p2d-tool-slot")!;
    expect(slot.querySelectorAll("input[type=radio]")).toHaveLength(3);
    expect(more().getAttribute("aria-label")).toBe("More shapes");
    expect(more().getAttribute("aria-haspopup")).toBe("menu");
    expect(more().getAttribute("aria-expanded")).toBe("false");
    expect(menu().matches(":popover-open")).toBe(false);
    expect(menu().getAttribute("role")).toBe("menu");
    expect([...menu().querySelectorAll("button")].map((b) => [b.value, b.textContent])).toEqual([
      ["rect", "Rect"],
      ["roundRect", "Rounded"],
      ["ellipse", "Ellipse"],
    ]);
  });

  it("is a group of one radio button each: the slot shows the one picked last, by any way", () => {
    const { editor, visible } = slots();
    editor.setTool("ellipse");
    expect(visible()).toContain("ellipse");
    expect(visible()).not.toContain("rect");
    editor.setTool("pen");
    expect(visible()).toContain("ellipse");
    editor.setTool("roundRect");
    expect(visible()).toContain("roundRect");
    expect(visible()).toHaveLength(5);
  });

  it("opens the menu with the ▾ button, focuses the one that is showing, and picks a shape", async () => {
    const { editor, more, menu, item, radio, visible } = slots();
    await userEvent.click(more());
    expect(menu().matches(":popover-open")).toBe(true);
    expect(more().getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(item("rect"));
    expect(item("rect").getAttribute("aria-checked")).toBe("false");

    await userEvent.click(item("ellipse"));

    expect(editor.tool).toBe("ellipse");
    expect(menu().matches(":popover-open")).toBe(false);
    expect(more().getAttribute("aria-expanded")).toBe("false");
    expect(visible()).toContain("ellipse");
    expect(radio("ellipse").checked).toBe(true);
    expect(document.activeElement).toBe(radio("ellipse"));
    await userEvent.click(more());
    expect(item("ellipse").getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(item("ellipse"));
  });

  it("is reached from the keyboard: ArrowDown opens it, the arrows, Home and End move, Enter picks", async () => {
    const { editor, more, menu, item, radio } = slots();
    more().focus();

    await userEvent.keyboard("{ArrowDown}");
    expect(menu().matches(":popover-open")).toBe(true);
    expect(document.activeElement).toBe(item("rect"));
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(item("roundRect"));
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(item("ellipse"));
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(item("rect"));
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(item("ellipse"));
    await userEvent.keyboard("{Home}");
    expect(document.activeElement).toBe(item("rect"));
    await userEvent.keyboard("{ArrowDown}{Enter}");

    expect(editor.tool).toBe("roundRect");
    expect(menu().matches(":popover-open")).toBe(false);
    expect(document.activeElement).toBe(radio("roundRect"));
  });

  it("opens with Enter and Space, and Escape closes it and gives the focus back to ▾", async () => {
    const { editor, more, menu } = slots();
    more().focus();
    await userEvent.keyboard("{Enter}");
    expect(menu().matches(":popover-open")).toBe(true);
    await userEvent.keyboard("{Escape}");
    expect(menu().matches(":popover-open")).toBe(false);
    expect(more().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(more());
    await userEvent.keyboard(" ");
    expect(menu().matches(":popover-open")).toBe(true);
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).toBe(more());
    expect(editor.tool).toBe("pen");
  });

  it("is one tab stop in the radio group: the arrows of the group skip the hidden shapes", async () => {
    const { editor, radio } = slots();
    radio("line").focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(editor.tool).toBe("rect");
    await userEvent.keyboard("{ArrowRight}");
    expect(editor.tool).toBe("eraser");
  });

  it("is an ordinary button when the editor has one shape, with no ▾", () => {
    const { toolbar, visible, radio } = slots([pen(), rect()]);
    expect(toolbar.element.querySelector(".p2d-tool-slot")).toBeNull();
    expect(toolbar.element.querySelector(".p2d-tool-more")).toBeNull();
    expect(visible()).toEqual(["pen", "rect"]);
    expect(radio("rect").checkVisibility()).toBe(true);
  });

  it("uses the words of the editor", () => {
    const { more, item } = slots(allTools(), "ja");
    expect(more().getAttribute("aria-label")).toBe("ほかの図形");
    expect(item("ellipse").textContent).toBe("楕円");
  });

  it("is disabled with the toolbar", () => {
    const { editor, more } = slots();
    editor.disabled = true;
    expect(more().matches(":disabled")).toBe(true);
  });

  it("has no accessibility problems that axe-core finds, shut or open, light or dark", async () => {
    for (const theme of ["light", "dark"]) {
      const { container, more, menu } = slots();
      container.dataset.p2dTheme = theme;
      container.style.background = theme === "dark" ? "#15171a" : "#ffffff";
      expect(await axeViolations(container)).toEqual([]);
      await userEvent.click(more());
      expect(menu().matches(":popover-open")).toBe(true);
      expect(await axeViolations(container)).toEqual([]);
      await userEvent.keyboard("{Escape}");
    }
  });
});

describe("the slots of the erasers and of the tools that select", () => {
  const mores = (toolbar: { element: HTMLElement }) => [
    ...toolbar.element.querySelectorAll<HTMLButtonElement>(".p2d-tool-more"),
  ];
  const itemsOf = (more: HTMLButtonElement) =>
    [...(more.nextElementSibling as HTMLElement).querySelectorAll("button")].map((b) => [
      b.value,
      b.textContent,
    ]);

  it("puts the eraser and the part eraser in one slot, and move and edit in another, each named by its group", () => {
    const { toolbar } = slots();
    const [, erasers, selection] = mores(toolbar) as [
      HTMLButtonElement,
      HTMLButtonElement,
      HTMLButtonElement,
    ];
    expect(mores(toolbar).map((more) => more.getAttribute("aria-label"))).toEqual([
      "More shapes",
      "More erasers",
      "More ways to select",
    ]);
    expect(itemsOf(erasers)).toEqual([
      ["eraser", "Eraser"],
      ["partEraser", "Trim"],
    ]);
    expect(itemsOf(selection)).toEqual([
      ["move", "Move"],
      ["edit", "Edit"],
    ]);
    expect(erasers.nextElementSibling?.getAttribute("aria-label")).toBe("More erasers");
  });

  it("names them in Japanese", () => {
    const { toolbar } = slots(allTools(), "ja");
    expect(mores(toolbar).map((more) => more.title)).toEqual([
      "ほかの図形",
      "ほかの消しゴム",
      "ほかの選び方",
    ]);
  });

  it("picks the part eraser and the edit tool from their menus, and the slots keep them as their faces", async () => {
    const { editor, toolbar, visible, radio } = slots();
    const [, erasers, selection] = mores(toolbar) as [
      HTMLButtonElement,
      HTMLButtonElement,
      HTMLButtonElement,
    ];
    const pick = async (more: HTMLButtonElement, id: string) => {
      await userEvent.click(more);
      await userEvent.click(
        (more.nextElementSibling as HTMLElement).querySelector<HTMLElement>(`[value="${id}"]`)!,
      );
    };

    await pick(erasers, "partEraser");
    expect(editor.tool).toBe("partEraser");
    expect(document.activeElement).toBe(radio("partEraser"));
    await pick(selection, "edit");
    expect(editor.tool).toBe("edit");
    expect(visible()).toEqual(["pen", "line", "rect", "partEraser", "edit"]);

    editor.setTool("pen");
    expect(visible()).toEqual(["pen", "line", "rect", "partEraser", "edit"]);
    editor.setTool("eraser");
    expect(visible()).toEqual(["pen", "line", "rect", "eraser", "edit"]);
  });

  it("names the ▾ of a group of your own by the text of the group", () => {
    const stamps = [pen({ id: "star", group: "Stamps" }), pen({ id: "heart", group: "Stamps" })];
    const { toolbar } = slots([pen(), ...stamps]);
    expect(mores(toolbar).map((more) => more.getAttribute("aria-label"))).toEqual(["Stamps"]);
  });
});
