import type { ShapeData } from "path2draw";
import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { page, server, userEvent } from "vitest/browser";
import { frames, key, setup } from "../../testing/app-main-mount.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

type Mounted = Awaited<ReturnType<typeof mount>>;
type At = readonly [number, number];

const PHONE = [390, 780] as const;
const NARROW_PHONE = [320, 640] as const;

async function mount(
  [width, height]: readonly [number, number] = PHONE,
  options: DrawingAppOptions = {},
) {
  await page.viewport(width, height);
  later(() => void page.viewport(1280, 800));
  const mounted = setup({ tool: "text", ...options }, width, height);
  const { app, root, canvas } = mounted;
  root.style.setProperty("--p2d-target", "44px");
  await frames();
  const fire = (type: string, [clientX, clientY]: At, pointerType = "touch") =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType,
        buttons: type === "pointerup" ? 0 : 1,
        clientX,
        clientY,
      }),
    );
  const drag = (from: At, to: At = from) => {
    fire("pointerdown", from);
    if (to !== from) fire("pointermove", to);
    fire("pointerup", to);
  };
  const field = () => root.querySelector<HTMLTextAreaElement>(".p2d-app-canvas + textarea");
  const typing = () => root.querySelector<HTMLElement>(".p2d-typing-size");
  const panel = () => root.querySelector(".p2d-size-panel") as HTMLElement;
  const named = (box: HTMLElement | null, name: string) =>
    box?.querySelector(`button[aria-label="${name}"]`) as HTMLButtonElement;
  const texts = (): ShapeData[] => app.drawing.shapes.filter((shape) => shape.text);
  const sizes = () => texts().map((shape) => shape.text?.size);
  const bar = root.querySelector(".p2d-selection") as HTMLElement;
  return { ...mounted, drawing: app.drawing, drag, field, typing, panel, named, texts, sizes, bar };
}

async function withTexts(
  screen: readonly [number, number] = PHONE,
  options: DrawingAppOptions = {},
  ids: readonly string[] = ["a"],
) {
  const mounted = await mount(screen, { tool: "select", ...options });
  const { drawing, canvas } = mounted;
  const box = canvas.getBoundingClientRect();
  const middle = drawing.pointOf({ clientX: box.left + 100, clientY: box.top + 300 });
  drawing.update(
    ids.map((id, i) => ({
      id,
      d: "M0 0H50V24H0Z",
      style: { fillStyle: "#1f2328" },
      text: { value: "Hello", size: 20 * (i + 1), family: "sans-serif" },
      transform: [1, 0, 0, 1, middle.x, middle.y + i * 60],
    })),
  );
  drawing.select(ids);
  await frames();
  return mounted;
}

const hold = (button: HTMLElement, type: string) =>
  button.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 7,
      isPrimary: true,
      pointerType: "touch",
      button: 0,
    }),
  );

const inside = (inner: DOMRect, width: number, height: number) =>
  inner.left >= 0 && inner.top >= 0 && inner.right <= width && inner.bottom <= height;

async function typeAndEnd(words: string) {
  await userEvent.keyboard(words);
  await userEvent.keyboard("{Escape}");
}

describe("the size of a new text in the app", () => {
  it("is as high as the drag, and the next press takes the size used last, also after another tool", async () => {
    const { app, canvas, drawing, drag, texts, sizes } = await mount();
    drag([60, 300]);
    await typeAndEnd("one");
    expect(sizes()).toEqual([20]);

    drag([200, 420], [60, 360]);
    await typeAndEnd("two");
    expect(sizes()[1]).toBeCloseTo(50, 1);
    const from = canvas.getBoundingClientRect();
    const corner = drawing.pointOf({ clientX: from.left + 60, clientY: from.top + 360 });
    expect(texts()[1]?.transform?.[4]).toBeCloseTo(corner.x, 1);
    expect(texts()[1]?.transform?.[5]).toBeCloseTo(corner.y, 1);

    key(canvas, { key: "p" });
    key(canvas, { key: "t" });
    expect(app.tool).toBe("text");
    drag([60, 500]);
    await typeAndEnd("three");
    expect(sizes()[2]).toBe(sizes()[1]);
    drawing.undo();
    expect(texts()).toHaveLength(2);
    drawing.undo();
    expect(texts()).toHaveLength(1);
  });

  it("is not kept from a drag that ended without a word, which adds nothing", async () => {
    const { drawing, drag, field, sizes } = await mount();
    drag([60, 300], [200, 400]);
    expect(field()).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(drawing.shapes).toHaveLength(0);
    expect(drawing.canUndo).toBe(false);
    drag([60, 300]);
    await typeAndEnd("a");
    expect(sizes()).toEqual([20]);
  });
});

describe("the size of a text while it is typed", () => {
  it("changes with a press beside the field, which keeps the words, the caret and the focus; all is one undo step", async () => {
    const { drawing, drag, field, typing, named, sizes } = await mount();
    drag([60, 300]);
    await userEvent.keyboard("Hello{ArrowLeft}");
    const open = field() as HTMLTextAreaElement;
    const before = open.getBoundingClientRect().height;
    await userEvent.click(named(typing(), "Larger text"));
    await userEvent.click(named(typing(), "Larger text"));
    expect(field()).toBe(open);
    expect(document.activeElement).toBe(open);
    expect([open.value, open.selectionStart]).toEqual(["Hello", 4]);
    expect(open.getBoundingClientRect().height).toBeCloseTo(before * 1.4, 0);
    expect(typing()?.querySelector("output")?.value).toBe("28");
    await userEvent.click(named(typing(), "Smaller text"));
    await typeAndEnd("!");
    expect(typing()).toBeNull();
    expect(sizes()).toEqual([24]);
    drawing.undo();
    expect(drawing.shapes).toHaveLength(0);

    drag([60, 300]);
    await typeAndEnd("next");
    expect(sizes()).toEqual([24]);
  });

  it("does not disturb an input method that is composing", async () => {
    const { drag, field, typing, named, texts } = await mount(PHONE, { lang: "ja" });
    drag([60, 300]);
    const open = field() as HTMLTextAreaElement;
    let ended = 0;
    open.addEventListener("compositionend", () => ended++);
    open.dispatchEvent(new CompositionEvent("compositionstart", { data: "" }));
    open.value = "にほ";
    open.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true }));
    await userEvent.click(named(typing(), "文字を大きく"));
    expect(document.activeElement).toBe(open);
    expect([field(), open.value, ended]).toEqual([open, "にほ", 0]);
    key(open, { key: "Escape", isComposing: true });
    expect(field()).toBe(open);
    open.value = "日本";
    open.dispatchEvent(new CompositionEvent("compositionend", { data: "日本" }));
    await userEvent.keyboard("{Escape}");
    expect(texts()[0]?.text).toEqual({ value: "日本", size: 24, family: "sans-serif" });
  });

  it("changes from the keyboard alone: Tab goes to the buttons, Shift+Tab back, Escape ends the text", async () => {
    const { drag, field, typing, named, sizes, texts } = await mount();
    drag([60, 300]);
    await userEvent.keyboard("ab");
    const open = field() as HTMLTextAreaElement;
    const buttons = () => [named(typing(), "Smaller text"), named(typing(), "Larger text")];
    // Safari leaves buttons out of the Tab order unless the Mac is set to have them in it
    const hasButtonsInTheTabOrder = server.browser !== "webkit";
    if (hasButtonsInTheTabOrder) await userEvent.keyboard("{Tab}{Tab}");
    else buttons()[1]?.focus();
    expect(document.activeElement).toBe(buttons()[1]);
    expect(field()).toBe(open);
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Enter}");
    expect(typing()?.querySelector("output")?.value).toBe("28");
    if (hasButtonsInTheTabOrder) await userEvent.keyboard("{Shift>}{Tab}{Tab}{/Shift}");
    else open.focus();
    expect(document.activeElement).toBe(open);
    await userEvent.keyboard("c");
    expect(open.value).toBe("abc");
    buttons()[0]?.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Escape}");
    expect(field()).toBeNull();
    expect(sizes()).toEqual([24]);
    expect(texts()[0]?.text?.value).toBe("abc");
  });

  it("goes on changing while a button is held, and stops with the release", async () => {
    const { drag, typing, named } = await mount();
    drag([60, 300]);
    const larger = named(typing(), "Larger text");
    const shown = () => Number(typing()?.querySelector("output")?.value);
    hold(larger, "pointerdown");
    await eventually(() => expect(shown()).toBeGreaterThanOrEqual(32));
    hold(larger, "pointerup");
    const released = shown();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(shown()).toBe(released);
  });

  it("has its buttons in sight, 44px large and off the first line, wherever the text is", async () => {
    for (const [width, height] of [PHONE, NARROW_PHONE, [844, 390]] as const) {
      const { app, container, drag, field, typing } = await mount([width, height]);
      for (const at of [
        [width / 2, height / 2],
        [width - 30, height / 2],
        [width / 2, 70],
      ] as const) {
        drag(at);
        const control = typing()?.getBoundingClientRect() as DOMRect;
        const line = field()?.getBoundingClientRect() as DOMRect;
        expect(inside(control, width, height)).toBe(true);
        expect(control.bottom <= line.top || control.top >= line.bottom).toBe(true);
        for (const button of typing()?.querySelectorAll("button") ?? []) {
          const { width: across, height: down } = button.getBoundingClientRect();
          expect(Math.min(across, down)).toBeGreaterThanOrEqual(44);
        }
        await userEvent.keyboard("{Escape}");
      }
      app.destroy();
      container.remove();
    }
  });

  it("changes together with the words of a text that is opened again, in one undo step", async () => {
    const { drawing, drag, field, typing, named, texts } = await withTexts();
    drawing.select([]);
    drag([110, 310]);
    drag([110, 310]);
    expect(field()?.value).toBe("Hello");
    await userEvent.click(named(typing(), "Larger text"));
    await typeAndEnd("!");
    expect(texts()[0]?.text).toMatchObject({ value: "Hello!", size: 24 });
    expect(texts()[0]?.d).toMatch(/V28\.8H0Z$/);
    drawing.undo();
    expect(texts()[0]?.text).toMatchObject({ value: "Hello", size: 20 });
  });
});

describe("the size of a selected text on its bar", () => {
  const open = async ({ bar, named, panel }: Mounted, name = "Size") => {
    await userEvent.click(named(bar, name));
    await eventually(() => expect(panel().checkVisibility()).toBe(true));
  };

  it("changes with each press as one undo step, while the buttons stay under the finger", async () => {
    const mounted = await withTexts();
    const { drawing, panel, named, sizes, texts, drag, app } = mounted;
    await open(mounted);
    const larger = named(panel(), "Larger text");
    const { left, top } = larger.getBoundingClientRect();
    await userEvent.click(larger);
    await userEvent.click(larger);
    expect(sizes()).toEqual([28]);
    expect(texts()[0]?.d).toMatch(/V33\.6H0Z$/);
    await frames();
    expect(larger.getBoundingClientRect()).toMatchObject({ left, top });
    drawing.undo();
    expect(sizes()).toEqual([24]);
    drawing.undo();
    expect(sizes()).toEqual([20]);
    expect(panel().querySelector("output")?.value).toBe("20");

    await userEvent.click(larger);
    app.tool = "text";
    drag([60, 600]);
    await typeAndEnd("new");
    expect(sizes()).toEqual([24, 24]);
  });

  it("shows the size while a button is held, and writes one undo step at the release", async () => {
    const mounted = await withTexts();
    const { drawing, panel, named, sizes } = mounted;
    await open(mounted);
    const smaller = named(panel(), "Smaller text");
    const shown = () => Number(panel().querySelector("output")?.value);
    hold(smaller, "pointerdown");
    await eventually(() => expect(shown()).toBeLessThanOrEqual(14));
    expect(sizes()).toEqual([20]);
    hold(smaller, "pointerup");
    expect(sizes()).toEqual([shown()]);
    drawing.undo();
    expect(sizes()).toEqual([20]);
  });

  it("changes every selected text in one step, and is there only when all that is selected is text", async () => {
    const mounted = await withTexts(PHONE, {}, ["a", "b"]);
    const { drawing, panel, named, sizes, bar } = mounted;
    await open(mounted);
    expect(panel().querySelector("output")?.value).toBe("Mixed");
    await userEvent.click(named(panel(), "Larger text"));
    expect(sizes()).toEqual([24, 48]);
    drawing.undo();
    expect(sizes()).toEqual([20, 40]);

    drawing.update([{ id: "line", d: "M0 0H50", style: { strokeStyle: "#000" } }]);
    drawing.select(["a", "line"]);
    expect(named(bar, "Size").hidden).toBe(true);
    await eventually(() => expect(panel().checkVisibility()).toBe(false));
  });

  it("counts the scale of a text that was resized by its corners", async () => {
    const mounted = await withTexts();
    const { drawing, panel, named, texts } = mounted;
    const [, , , , x = 0, y = 0] = texts()[0]?.transform ?? [];
    drawing.update([{ id: "a", transform: [2, 0, 0, 2, x, y] }]);
    await open(mounted);
    expect(panel().querySelector("output")?.value).toBe("40");
    await userEvent.click(named(panel(), "Larger text"));
    expect(texts()[0]).toMatchObject({ text: { size: 24 }, transform: [2, 0, 0, 2, x, y] });
  });

  it("changes from the keyboard alone, and Escape gives the focus back to the button", async () => {
    const mounted = await withTexts();
    const { bar, named, panel, sizes, drawing } = mounted;
    named(bar, "Size").focus();
    await userEvent.keyboard("{Enter}");
    await eventually(() => expect(document.activeElement).toBe(named(panel(), "Larger text")));
    await userEvent.keyboard("{Enter}");
    expect(sizes()).toEqual([24]);
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).toBe(named(bar, "Size"));
    expect(drawing.selection.ids).toEqual(["a"]);
  });

  it("leaves the bar in one line on a narrow phone, with 44px buttons and room for one more", async () => {
    for (const lang of ["en", "ja"] as const) {
      const { app, bar, container } = await withTexts(NARROW_PHONE, { lang });
      const buttons = [...bar.querySelectorAll("button")].filter((button) => !button.hidden);
      const boxes = buttons.map((button) => button.getBoundingClientRect());
      expect(new Set(boxes.map((box) => Math.round(box.top))).size).toBe(1);
      for (const box of boxes) {
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      }
      const ROOM = 320 - 2 * 8;
      const EDGES = 2 * 3;
      expect((buttons.length + 1) * 44 + EDGES).toBeLessThanOrEqual(ROOM);
      app.destroy();
      container.remove();
    }
  });
});

describe("the steps of the size, and axe-core", () => {
  for (const theme of ["light", "dark"] as const) {
    for (const lang of ["en", "ja"] as const) {
      it(`finds no violation beside a field and on the bar, ${theme}, ${lang}`, async () => {
        const mounted = await withTexts(NARROW_PHONE, { theme, lang });
        const { root, app, bar, drag, named, panel, typing } = mounted;
        await userEvent.click(named(bar, lang === "ja" ? "サイズ" : "Size"));
        await eventually(() => expect(panel().checkVisibility()).toBe(true));
        expect(await axeViolations(root)).toEqual([]);
        await userEvent.keyboard("{Escape}");
        app.tool = "text";
        drag([60, 400]);
        expect(typing()).not.toBeNull();
        expect(await axeViolations(root)).toEqual([]);
      });
    }
  }
});
