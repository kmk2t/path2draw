import { penTool } from "path2draw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { inApp, LINE, stroke, THEMES } from "../../testing/app-toolbar-app.ts";
import { $, frames, openPage, pixel } from "../../testing/page.ts";
import { axeViolations } from "../../testing/ui.ts";
import html from "./index.html?raw";

const TOOLS = [
  "select",
  "pen",
  "eraser",
  "partEraser",
  "line",
  "rect",
  "roundRect",
  "ellipse",
  "text",
] as const;
const WITH_MOVE_AND_EDIT = [
  "pen",
  "line",
  "text",
  "rect",
  "roundRect",
  "ellipse",
  "eraser",
  "partEraser",
  "move",
  "edit",
] as const;

const radio = (root: Element, id: string) =>
  root.querySelector<HTMLInputElement>(`.p2d-toolbar input[value="${id}"]`)!;
const face = (root: Element, id: string) =>
  root.querySelector<HTMLElement>(`.p2d-toolbar [data-tool="${id}"] .p2d-tool-face`)!;
const visible = (root: Element) =>
  [...root.querySelectorAll<HTMLInputElement>(".p2d-toolbar input[type=radio]")]
    .filter((r) => r.checkVisibility())
    .map((r) => r.value);
const mores = (root: Element) => [...root.querySelectorAll<HTMLButtonElement>(".p2d-tool-more")];
const shapesSlot = (root: Element) =>
  root.querySelector<HTMLButtonElement>('.p2d-tool-slot:has([data-tool="rect"]) .p2d-tool-more')!;
const menuOf = (more: HTMLButtonElement) => more.nextElementSibling as HTMLElement;
const itemOf = (more: HTMLButtonElement, id: string) =>
  menuOf(more).querySelector<HTMLButtonElement>(`[value="${id}"]`)!;
/** The name of a line of a menu, without the key at its end */
const nameOf = (item: HTMLElement) =>
  [...item.childNodes]
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent)
    .join("");
const itemsOf = (more: HTMLButtonElement) =>
  [...menuOf(more).querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')].map((b) => [
    b.value,
    nameOf(b),
  ]);
const isOpen = (more: HTMLButtonElement) => menuOf(more).matches(":popover-open");

describe("the page app-toolbar", () => {
  it("shows the tools, the named colors and the widths of its options, and draws with the ones pressed", async () => {
    const canvas = openPage(html);
    expect(canvas).toBeNull();
    await import("./main.ts");
    await frames();
    const root = $(".p2d-app");
    const appCanvas = $<HTMLCanvasElement>(".p2d-app-canvas", root);
    appCanvas.setPointerCapture = () => {};
    expect(
      [...root.querySelectorAll<HTMLInputElement>(".p2d-toolbar input")].map((r) => r.value),
    ).toEqual(["pen", "line", "rect", "ellipse", "eraser", "move"]);
    expect(
      [
        ...root.querySelectorAll(".p2d-palette-swatches input[type=radio]:not(.p2d-inspector *)"),
      ].map((r) => r.getAttribute("aria-label")),
    ).toEqual(["#1f2328", "Signal red", "#1c7ed6"]);
    expect(
      [...root.querySelectorAll(".p2d-widths input[type=radio]:not(.p2d-inspector *)")].map(
        (r) => (r as HTMLInputElement).value,
      ),
    ).toEqual(["2", "5", "12"]);
    expect(root.querySelector(".p2d-paint-button")).toBeNull();

    const swatch = $<HTMLElement>('input[aria-label="Signal red"] + .p2d-chip-face', root);
    await userEvent.click(swatch);
    await userEvent.click($<HTMLElement>('input[value="12"] + .p2d-chip-face', root));
    await stroke(appCanvas, LINE);
    const [r, g, b, a] = pixel(appCanvas, 0.2, 0.2);
    expect([r > 180, g < 90, b < 90, a]).toEqual([true, true, true, 255]);
  });
});

describe("the tools of the app", () => {
  it("has one radio button for each tool, in a group named Tool, with the pen checked", () => {
    const { root } = inApp();
    const toolbar = root.querySelector<HTMLFieldSetElement>(".p2d-toolbar")!;
    expect(toolbar.tagName).toBe("FIELDSET");
    expect(toolbar.querySelector("legend")?.textContent).toBe("Tool");
    const radios = [...toolbar.querySelectorAll<HTMLInputElement>("input[type=radio]")];
    expect(radios.map((r) => r.value)).toEqual(TOOLS);
    expect(new Set(radios.map((r) => r.name)).size).toBe(1);
    expect(radio(root, "pen").checked).toBe(true);
    expect(radio(root, "pen").labels?.[0]?.textContent).toBe("Pen");
    expect(radio(root, "partEraser").labels?.[0]?.title).toBe("Erase where you rub (Shift+E)");
  });

  it("switches the tool of the app and the drawing when a button is pressed", async () => {
    const { app, root } = inApp();
    const before = app.drawing.tool;

    await userEvent.click(face(root, "eraser"));

    expect(app.tool).toBe("eraser");
    expect(radio(root, "eraser").checked).toBe(true);
    expect(app.drawing.tool).not.toBe(before);
    expect(app.drawing.tool).not.toBeNull();
  });

  it("keeps the buttons in reach of the keyboard: the arrow keys switch the tool", async () => {
    const { app, root } = inApp();
    radio(root, "pen").focus();
    expect(document.activeElement).toBe(radio(root, "pen"));

    await userEvent.keyboard("{ArrowRight}");

    expect(document.activeElement).toBe(radio(root, "eraser"));
    expect(app.tool).toBe("eraser");
  });

  it("follows app.tool, and starts with the tool of the tool option", () => {
    const { app, root } = inApp();
    app.tool = "select";
    expect(radio(root, "select").checked).toBe(true);
    expect(radio(root, "pen").checked).toBe(false);
    expect(radio(inApp({ tool: "rect" }).root, "rect").checked).toBe(true);
    expect(() => {
      app.tool = "nope";
    }).toThrow(TypeError);
  });

  it("is disabled while the app is, and the drawing has no tool", async () => {
    const { app, root } = inApp();
    app.disabled = true;

    expect(app.drawing.tool).toBeNull();
    expect(root.querySelector<HTMLFieldSetElement>(".p2d-toolbar")!.disabled).toBe(true);
    expect(radio(root, "rect").matches(":disabled")).toBe(true);
    await userEvent.click(face(root, "rect"), { force: true });
    expect(app.tool).toBe("pen");
    expect(app.drawing.tool).toBeNull();

    app.disabled = false;
    expect(root.querySelector<HTMLFieldSetElement>(".p2d-toolbar")!.disabled).toBe(false);
    expect(app.drawing.tool).not.toBeNull();
  });

  it("is a row under a wide canvas, and keeps the names of the tools for screen readers", async () => {
    const { root } = inApp({ width: 800, height: 600 }, 1000, 640);
    await frames();
    const pen = face(root, "pen").getBoundingClientRect();
    const line = face(root, "line").getBoundingClientRect();
    expect(line.left).toBeGreaterThanOrEqual(pen.right);
    expect(line.top).toBe(pen.top);
    expect(pen.top).toBeGreaterThanOrEqual(
      root.querySelector(".p2d-app-stage")!.getBoundingClientRect().bottom,
    );
    expect(radio(root, "pen").labels?.[0]?.textContent).toBe("Pen");
  });

  it("is a row under a narrow canvas", async () => {
    const { root } = inApp({}, 390, 640);
    await frames();
    const tops = visible(root).map((id) => Math.round(face(root, id).getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(1);
  });

  it("uses the words of lang", () => {
    const { root } = inApp({ lang: "ja" });
    expect(root.querySelector(".p2d-toolbar legend")?.textContent).toBe("道具");
    expect(radio(root, "eraser").labels?.[0]?.textContent).toBe("消しゴム");
  });

  it("has only the tools of the tools option, and gives each app its own radio group", () => {
    const one = inApp({ tools: ["pen", "eraser"] });
    const two = inApp({ tools: ["pen", "eraser"] });
    const names = [one, two].map((a) =>
      a.root.querySelector(".p2d-toolbar input")?.getAttribute("name"),
    );
    expect(names[0]).not.toBe(names[1]);
    expect(one.root.querySelectorAll(".p2d-toolbar input")).toHaveLength(2);
    one.app.tool = "eraser";
    expect(one.root.querySelector<HTMLInputElement>(".p2d-toolbar input:checked")?.value).toBe(
      "eraser",
    );
    expect(two.root.querySelector<HTMLInputElement>(".p2d-toolbar input:checked")?.value).toBe(
      "pen",
    );
  });

  it("is taken away with the app, and the container is as it was", () => {
    const { app, container } = inApp();
    app.destroy();
    expect(container.children).toHaveLength(0);
  });

  it("has no accessibility problems that axe-core finds, light or dark, enabled or disabled", async () => {
    for (const theme of THEMES) {
      const { app, container } = inApp({ theme });
      expect(await axeViolations(container)).toEqual([]);
      app.disabled = true;
      expect(await axeViolations(container)).toEqual([]);
    }
  });

  it("opens, closes on an outside press, and closes on Escape when the Popover API is unavailable", () => {
    const popoverDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "popover");
    const showDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "showPopover");
    try {
      Object.defineProperty(HTMLElement.prototype, "popover", {
        configurable: true,
        get: () => undefined,
      });
      Reflect.deleteProperty(HTMLElement.prototype, "showPopover");
      const { root } = inApp();
      const more = mores(root)[0]!;
      const menu = menuOf(more);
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

describe("the slot of the shapes in the toolbar", () => {
  it("puts the rectangle, the rounded rectangle and the ellipse in one slot that shows only the first", () => {
    const { root } = inApp();
    const more = shapesSlot(root);
    expect(visible(root)).toEqual(["select", "pen", "eraser", "line", "rect", "text"]);
    expect(
      shapesSlot(root).closest(".p2d-tool-slot")!.querySelectorAll("input[type=radio]"),
    ).toHaveLength(3);
    expect(more.getAttribute("aria-label")).toBe("Shapes");
    expect(more.getAttribute("aria-haspopup")).toBe("menu");
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(isOpen(more)).toBe(false);
    expect(menuOf(more).getAttribute("role")).toBe("menu");
    expect(itemsOf(more)).toEqual([
      ["rect", "Rectangle"],
      ["roundRect", "Rounded rectangle"],
      ["ellipse", "Circle"],
    ]);
  });

  it("is a group of one radio button each: the slot shows the one picked last, by any way", () => {
    const { app, root } = inApp();
    app.tool = "ellipse";
    expect(visible(root)).toContain("ellipse");
    expect(visible(root)).not.toContain("rect");
    app.tool = "pen";
    expect(visible(root)).toContain("ellipse");
    app.tool = "roundRect";
    expect(visible(root)).toContain("roundRect");
    expect(visible(root)).toHaveLength(6);
  });

  it("opens the menu at a press on the slot, focuses the one that is showing, and picks a shape", async () => {
    const { app, root } = inApp();
    const more = shapesSlot(root);
    await userEvent.click(face(root, "rect"));
    expect(isOpen(more)).toBe(true);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(itemOf(more, "rect"));
    expect(itemOf(more, "rect").getAttribute("aria-checked")).toBe("true");

    await userEvent.click(itemOf(more, "ellipse"));

    expect(app.tool).toBe("ellipse");
    expect(isOpen(more)).toBe(false);
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(visible(root)).toContain("ellipse");
    expect(radio(root, "ellipse").checked).toBe(true);
    expect(document.activeElement).toBe(radio(root, "ellipse"));
    await userEvent.click(face(root, "ellipse"));
    expect(itemOf(more, "ellipse").getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(itemOf(more, "ellipse"));
  });

  it("shows the key of each tool at the end of its line, in one column, and tells it to a screen reader", async () => {
    const { root } = inApp();
    const more = shapesSlot(root);
    more.click();
    const keys = ["rect", "roundRect", "ellipse"].map((id) => {
      const item = itemOf(more, id);
      const key = item.querySelector<HTMLElement>(".p2d-key")!;
      expect(key.tagName).toBe("KBD");
      expect(key.getAttribute("aria-hidden")).toBe("true");
      expect(item.getAttribute("aria-keyshortcuts")).toBe(key.textContent);
      return key;
    });
    expect(keys.map((key) => key.textContent)).toEqual(["R", "Shift+R", "O"]);
    // The line of the chosen tool has a check mark too: the keys still end at the same place
    itemOf(more, "rect").click();
    more.click();
    const ends = keys.map((key) => Math.round(key.getBoundingClientRect().right));
    expect(new Set(ends).size).toBe(1);
    for (const key of keys) {
      const item = key.parentElement as HTMLElement;
      expect(key.getBoundingClientRect().right).toBeLessThanOrEqual(
        item.getBoundingClientRect().right,
      );
      expect(key.getBoundingClientRect().left).toBeGreaterThan(
        item.querySelector(".p2d-icon")!.getBoundingClientRect().right,
      );
    }
  });

  it("is reached from the keyboard: ArrowDown opens it, the arrows, Home and End move, Enter picks", async () => {
    const { app, root } = inApp();
    const more = shapesSlot(root);
    more.focus();

    await userEvent.keyboard("{ArrowDown}");
    expect(isOpen(more)).toBe(true);
    expect(document.activeElement).toBe(itemOf(more, "rect"));
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(itemOf(more, "roundRect"));
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(itemOf(more, "ellipse"));
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(itemOf(more, "rect"));
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(itemOf(more, "ellipse"));
    await userEvent.keyboard("{Home}");
    expect(document.activeElement).toBe(itemOf(more, "rect"));
    await userEvent.keyboard("{ArrowDown}{Enter}");

    expect(app.tool).toBe("roundRect");
    expect(isOpen(more)).toBe(false);
    expect(document.activeElement).toBe(radio(root, "roundRect"));
  });

  it("opens with Enter and Space, and Escape closes it and gives the focus back to ▾", async () => {
    const { app, root } = inApp();
    const more = shapesSlot(root);
    more.focus();
    await userEvent.keyboard("{Enter}");
    expect(isOpen(more)).toBe(true);
    await userEvent.keyboard("{Escape}");
    expect(isOpen(more)).toBe(false);
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(more);
    await userEvent.keyboard(" ");
    expect(isOpen(more)).toBe(true);
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).toBe(more);
    expect(app.tool).toBe("pen");
  });

  it("is one tab stop in the radio group: the arrows of the group skip the hidden shapes", async () => {
    const { app, root } = inApp();
    radio(root, "line").focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(app.tool).toBe("rect");
    await userEvent.keyboard("{ArrowRight}");
    expect(app.tool).toBe("text");
  });

  it("is an ordinary button when the app has one shape, with no ▾", () => {
    const { root } = inApp({ tools: ["pen", "rect"] });
    expect(root.querySelector(".p2d-tool-slot")).toBeNull();
    expect(root.querySelector(".p2d-tool-more")).toBeNull();
    expect(visible(root)).toEqual(["pen", "rect"]);
    expect(radio(root, "rect").checkVisibility()).toBe(true);
  });

  it("uses the words of lang", () => {
    const { root } = inApp({ lang: "ja" });
    const more = shapesSlot(root);
    expect(more.getAttribute("aria-label")).toBe("図形");
    expect(nameOf(itemOf(more, "ellipse"))).toBe("円");
  });

  it("is disabled with the app", () => {
    const { app, root } = inApp();
    app.disabled = true;
    expect(shapesSlot(root).matches(":disabled")).toBe(true);
  });

  it("has no accessibility problems that axe-core finds, shut or open, light or dark", async () => {
    for (const theme of THEMES) {
      const { container, root } = inApp({ theme });
      const more = shapesSlot(root);
      expect(await axeViolations(container)).toEqual([]);
      await userEvent.click(face(root, "rect"));
      expect(isOpen(more)).toBe(true);
      expect(await axeViolations(container)).toEqual([]);
      await userEvent.keyboard("{Escape}");
    }
  });
});

describe("the slots of the erasers and of the tools that select", () => {
  it("puts the eraser and the part eraser in one slot, and move and edit in another, each named by its group", () => {
    const { root } = inApp({ tools: WITH_MOVE_AND_EDIT });
    const [, erasers, selection] = mores(root) as [
      HTMLButtonElement,
      HTMLButtonElement,
      HTMLButtonElement,
    ];
    expect(mores(root).map((more) => more.getAttribute("aria-label"))).toEqual([
      "Shapes",
      "Eraser",
      "More ways to select",
    ]);
    expect(itemsOf(erasers)).toEqual([
      ["eraser", "Erase whole lines"],
      ["partEraser", "Erase where you rub"],
    ]);
    expect(itemsOf(selection)).toEqual([
      ["move", "Move"],
      ["edit", "Edit"],
    ]);
    expect(menuOf(erasers).getAttribute("aria-label")).toBe("Eraser");
  });

  it("names them in Japanese", () => {
    const { root } = inApp({ lang: "ja", tools: WITH_MOVE_AND_EDIT });
    expect(mores(root).map((more) => more.title)).toEqual(["図形", "消しゴム", "ほかの選び方"]);
  });

  it("picks the part eraser and the edit tool from their menus, and the slots keep them as their faces", async () => {
    const { app, root } = inApp({ tools: WITH_MOVE_AND_EDIT });
    const [, erasers, selection] = mores(root) as [
      HTMLButtonElement,
      HTMLButtonElement,
      HTMLButtonElement,
    ];
    const pick = async (more: HTMLButtonElement, id: string) => {
      await userEvent.click(more.parentElement!.querySelector(".p2d-tool:not([hidden])")!);
      await userEvent.click(itemOf(more, id));
    };

    await pick(erasers, "partEraser");
    expect(app.tool).toBe("partEraser");
    expect(document.activeElement).toBe(radio(root, "partEraser"));
    await pick(selection, "edit");
    expect(app.tool).toBe("edit");
    expect(visible(root)).toEqual(["pen", "line", "text", "rect", "partEraser", "edit"]);

    app.tool = "pen";
    expect(visible(root)).toEqual(["pen", "line", "text", "rect", "partEraser", "edit"]);
    app.tool = "eraser";
    expect(visible(root)).toEqual(["pen", "line", "text", "rect", "eraser", "edit"]);
  });

  it("names the ▾ of a group of your own by the text of the group", () => {
    const stamp = (id: string) => ({
      id,
      group: "Stamps",
      paints: true,
      selects: false,
      icon: "<svg viewBox='0 0 24 24'></svg>",
      label: id,
      make: () => penTool(),
    });
    const { root } = inApp({ tools: ["pen", stamp("star"), stamp("heart")] });
    expect(mores(root).map((more) => more.getAttribute("aria-label"))).toEqual(["Stamps"]);
  });
});

describe("the name on the button of a slot", () => {
  const caption = (root: Element, id: string) =>
    face(root, id).querySelector(".p2d-tool-label")!.textContent;
  const spoken = (root: Element, id: string) => radio(root, id).getAttribute("aria-label");

  it("stays Shapes when the circle is picked: the picture is the circle, and the screen reader hears both", async () => {
    const { root } = inApp();
    const more = shapesSlot(root);
    await userEvent.click(face(root, "rect"));
    await userEvent.click(itemOf(more, "ellipse"));

    expect(face(root, "ellipse").checkVisibility()).toBe(true);
    expect(caption(root, "ellipse")).toBe("Shapes");
    expect(face(root, "ellipse").querySelector(".p2d-icon")!.innerHTML).toBe(
      itemOf(more, "ellipse").querySelector(".p2d-icon")!.innerHTML,
    );
    expect(spoken(root, "ellipse")).toBe("Shapes: Circle");
  });

  it("is Eraser where the app has one eraser only", () => {
    const { root } = inApp({ tools: ["pen", "eraser"] });
    expect(caption(root, "eraser")).toBe("Eraser");
    expect(spoken(root, "eraser")).toBe("Eraser: Erase whole lines");
    const japanese = inApp({ lang: "ja", tools: ["pen", "eraser"] });
    expect(caption(japanese.root, "eraser")).toBe("消しゴム");
    expect(spoken(japanese.root, "eraser")).toBe("消しゴム: まるごと消す");
  });

  it("is the name of the tool for the selecting tools, a group of the app and a single shape", () => {
    const { root } = inApp({ tools: ["rect", "move", "edit", { id: "pen", group: "pens" }] });
    expect([caption(root, "rect"), caption(root, "move"), caption(root, "pen")]).toEqual([
      "Rectangle",
      "Move",
      "Pen",
    ]);
    expect(spoken(root, "rect")).toBeNull();
    const own = inApp({
      tools: [
        { id: "pen", group: "pens" },
        { id: "line", group: "pens" },
      ],
    });
    expect(caption(own.root, "pen")).toBe("Pen");
  });

  for (const [lang, names] of [
    ["en", ["Rounded rectangle", "Erase where you rub"]],
    ["ja", ["角丸四角", "なぞった所だけ消す"]],
  ] as const) {
    for (const width of [1000, 328]) {
      it(`is its own name for a tool with group: undefined, none of it cut off (${lang}, ${width}px)`, () => {
        const tools = [
          "pen",
          { id: "roundRect", group: undefined },
          { id: "partEraser", group: undefined },
        ] as const;
        const { root } = inApp({ lang, tools }, width);
        for (const [i, id] of (["roundRect", "partEraser"] as const).entries()) {
          expect(caption(root, id)).toBe(names[i]);
          const label = face(root, id).querySelector<HTMLElement>(".p2d-tool-label")!;
          const text = label.getBoundingClientRect();
          const button = face(root, id).getBoundingClientRect();
          expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
          expect(text.left).toBeGreaterThanOrEqual(button.left);
          expect(text.right).toBeLessThanOrEqual(button.right);
          expect(button.width).toBeLessThanOrEqual(90);
        }
      });
    }
  }
});
