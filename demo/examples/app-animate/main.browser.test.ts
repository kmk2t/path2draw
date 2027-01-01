import type { ShapeMotion } from "path2draw";
import { animate } from "path2draw/animate";
import {
  type DrawingAppOptions,
  type ExportedFile,
  mountDrawingApp,
  openDrawingAppDialog,
} from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { fire, setup as setupInspector } from "../../testing/app-inspector-fields.ts";
import { dragOn, LINE, mountApp, press, theme } from "../../testing/app-layers-mount.ts";
import { exportAs } from "../../testing/app-pages.ts";
import { $, frames, openPage } from "../../testing/page.ts";
import { shapeOf } from "../../testing/shapes.ts";
import { axeViolations, openLayers, openSettings } from "../../testing/ui.ts";
import { eventually, laidOut, until } from "../../testing/wait.ts";
import html from "./index.html?raw";

const LONG_MOVE: ShapeMotion = { type: "move", x: 300, y: 0, duration: 30 };
const SHORT_MOVE: ShapeMotion = { type: "move", x: 300, y: 0, duration: 0.2 };

const nameOf = (e: Element | null) => e?.getAttribute("aria-label") ?? e?.textContent;

function setup(options: DrawingAppOptions = {}) {
  const parts = setupInspector({ animate, ...options });
  const { drawing, root, part, rect } = parts;
  const play = () => part<HTMLButtonElement>(".p2d-play button");
  const motion = () => part<HTMLDetailsElement>('.p2d-inspector details[data-section="motion"]');
  const kind = () => motion().querySelector("select") as HTMLSelectElement;
  const field = (key: string) =>
    motion().querySelector(`input[id$="-motion-${key}"]`) as HTMLInputElement;
  const choice = (value: string) =>
    motion().querySelector(`input[type="radio"][value="${value}"]`) as HTMLInputElement;
  const button = (name: string) =>
    [...motion().querySelectorAll("button")].find(
      (b) => b.textContent === name,
    ) as HTMLButtonElement;
  const motionOf = (id = rect) => shapeOf(drawing, id)?.motion;
  const open = (given?: ShapeMotion) => {
    if (given) drawing.update([{ id: rect, motion: given }]);
    drawing.select([rect]);
    motion().open = true;
  };
  const playing = () => root.dataset.p2dMotion;
  const shown = () =>
    [...motion().querySelectorAll<HTMLElement>("label, legend, [role=radiogroup]")]
      .filter((e) => e.checkVisibility())
      .map((e) => e.textContent);
  return {
    ...parts,
    play,
    motion,
    kind,
    field,
    choice,
    button,
    motionOf,
    open,
    playing,
    shown,
  };
}

describe("the page app-animate", () => {
  it("has motions from the start, and lets a person give one to the heart and play it", async () => {
    openPage(html);
    await import("./main.ts");
    await frames();
    const root = $(".p2d-app");
    const play = $<HTMLButtonElement>(".p2d-play button", root);
    expect(play.disabled).toBe(false);
    openLayers(root);
    const motion = $<HTMLDetailsElement>('details[data-section="motion"]', root);
    motion.open = true;
    fire($<HTMLSelectElement>("select", motion), "scale", "change");
    expect(await axeViolations(document.body)).toEqual([]);
    expect(nameOf(play)).toBe("Stop");
    play.click();
    expect(nameOf(play)).toBe("Play");
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("an app without animate", () => {
  it("has no Play, no Motion and the SVG at rest, also for a shape with a motion", async () => {
    const files: ExportedFile[] = [];
    const { drawing, rect, root, part } = setupInspector({
      onExport: (file) => {
        files.push(file);
      },
    });
    drawing.update([{ id: rect, motion: LONG_MOVE }]);
    drawing.select([rect]);
    expect(part(".p2d-play")).toBeNull();
    expect(part('[data-section="motion"]')).toBeNull();
    await exportAs(root, "svg");
    await until(() => files.length === 1);
    expect(await files[0]?.blob.text()).not.toContain("<animate");
  });

  it("refuses an animate that is not the one of path2draw/animate", () => {
    const container = document.createElement("div");
    for (const wrong of [true, () => ({ playing: false, play() {}, stop() {} })]) {
      expect(() => mountDrawingApp(container, { animate: wrong as never })).toThrow(
        "animate must be the animate of path2draw/animate",
      );
    }
    expect(container.childElementCount).toBe(0);
  });
});

describe("Play", () => {
  it("is between Insert image and Save, and disabled until a shape that shows has a motion", () => {
    const { drawing, rect, play, root } = setup();
    const kinds = [...root.querySelectorAll(".p2d-insert, .p2d-play, .p2d-export")];
    expect(kinds.map((e) => e.className.match(/p2d-(insert|play|export)/)?.[1])).toEqual([
      "insert",
      "play",
      "export",
    ]);
    expect(nameOf(play())).toBe("Play");
    expect(play().disabled).toBe(true);
    drawing.update([{ id: rect, motion: LONG_MOVE }]);
    expect(play().disabled).toBe(false);
    expect(nameOf(play())).toBe("Stop");
    drawing.update([{ id: rect, hidden: true }]);
    expect(nameOf(play())).toBe("Play");
    expect(play().disabled).toBe(true);
  });

  it.each(["move", "draw"] as const)(
    "is disabled with the app while the page plays a motion set to once one time: %s",
    async (type) => {
      const { drawing, open, playing, inspector, root } = setup();
      const states: (string | undefined)[] = [];
      const observer = new MutationObserver(() => states.push(playing()));
      observer.observe(root, { attributeFilter: ["data-p2d-motion"] });
      open(type === "move" ? SHORT_MOVE : { type, duration: 0.2 });
      animate(drawing).play();
      await until(() => states.length === 2);
      expect(states).toEqual(["play", undefined]);
      expect(inspector().disabled).toBe(false);
      observer.disconnect();
    },
  );

  it("is Stop while the page plays a loop again and again, with the tools and the details disabled, and Stop ends it", async () => {
    const { app, open, play, playing, inspector, root, drawing, canvas } = setup();
    open({ ...SHORT_MOVE, repeat: "loop" });
    animate(drawing).play();
    expect(nameOf(play())).toBe("Stop");
    expect(play().disabled).toBe(false);
    expect(play().getAttribute("aria-pressed")).toBeNull();
    expect(playing()).toBe("play");
    const tools = [...root.querySelectorAll<HTMLButtonElement>(".p2d-toolbar button")];
    expect(tools.length).toBeGreaterThan(0);
    expect(tools.every((b) => b.matches(":disabled"))).toBe(true);
    expect(inspector().disabled).toBe(true);
    expect(app.disabled).toBe(false);
    const count = drawing.shapes.length;
    dragOn(canvas, LINE);
    expect(drawing.shapes).toHaveLength(count);
    await new Promise((r) => setTimeout(r, 2.5 * SHORT_MOVE.duration * 1000));
    expect(playing()).toBe("play");
    play().click();
    expect(nameOf(play())).toBe("Play");
    expect(playing()).toBeUndefined();
    expect(inspector().disabled).toBe(false);
    expect(tools.some((b) => b.matches(":disabled"))).toBe(false);
  });

  it("lets Escape end what the page plays, which does nothing else, also without the shortcuts and in the open sheet", () => {
    for (const options of [{}, { shortcuts: false }] as const) {
      const { open, play, playing, drawing, rect, root } = setup(options);
      open(LONG_MOVE);
      animate(drawing).play();
      expect(press(root, "Escape").defaultPrevented).toBe(true);
      expect(playing()).toBeUndefined();
      expect(nameOf(play())).toBe("Stop");
      expect(drawing.selection.ids).toEqual([rect]);
    }
  });

  it("stops when the page disables the app, and cannot be pressed then", () => {
    const { app, open, play, inspector } = setup();
    open(LONG_MOVE);
    app.disabled = true;
    app.disabled = true;
    expect(nameOf(play())).toBe("Play");
    expect(play().disabled).toBe(true);
    expect(inspector().disabled).toBe(true);
    app.disabled = false;
    expect(play().disabled).toBe(false);
    expect(nameOf(play())).toBe("Stop");
    expect(inspector().disabled).toBe(false);
    play().click();
    app.disabled = true;
    app.disabled = false;
    expect(nameOf(play())).toBe("Play");
  });

  it("follows the player of the drawing that the page plays itself", () => {
    const { drawing, open, play } = setup();
    open(LONG_MOVE);
    animate(drawing).play();
    expect(nameOf(play())).toBe("Stop");
    animate(drawing).stop();
    expect(nameOf(play())).toBe("Play");
  });

  it("takes the focus from a part it disables to the app, which the page disabling the app does not", () => {
    const { app, drawing, open, field, root } = setup();
    open(LONG_MOVE);
    field("x").focus();
    app.disabled = true;
    app.disabled = false;
    expect(document.activeElement).not.toBe(root);
    field("x").focus();
    animate(drawing).play();
    expect(document.activeElement).toBe(root);
  });

  it("keeps the details where they were scrolled to", async () => {
    const { drawing, open, inspector } = setup();
    open(LONG_MOVE);
    await laidOut();
    inspector().scrollTop = 120;
    const { scrollTop } = inspector();
    expect(scrollTop).toBeGreaterThan(0);
    animate(drawing).play();
    animate(drawing).stop();
    expect(inspector().scrollTop).toBe(scrollTop);
  });
});

describe("Motion", () => {
  it("is a closed part under Effects, with the same fields for one shape and for several", () => {
    const { drawing, rect, line, motion, kind, button, part } = setup();
    drawing.select([rect]);
    expect(motion().open).toBe(false);
    expect(motion().querySelector("summary")?.textContent).toBe("Motion");
    expect(motion().previousElementSibling).toBe(part('details[data-section="effects"]'));
    motion().open = true;
    expect(kind().checkVisibility()).toBe(true);
    drawing.select([rect, line]);
    const morph = button("Morph the lower shape into the upper one");
    expect([kind(), morph].map((field) => field.checkVisibility())).toEqual([true, true]);
    expect([kind().disabled, morph.disabled]).toEqual([true, false]);
    const third = drawing.update([{ d: "M0 0H9V9Z", style: { fillStyle: "#000" } }]);
    drawing.select([rect, line, ...third]);
    expect([kind(), morph].map((field) => field.checkVisibility())).toEqual([true, true]);
    expect([kind().disabled, morph.disabled]).toEqual([true, true]);
    expect(kind().selectedIndex).toBe(-1);
    drawing.select([rect]);
    expect([kind().disabled, morph.disabled]).toEqual([false, true]);
    expect(kind().value).toBe("");
  });

  it("has the fields of each kind, and each kind is one undo step", () => {
    const { drawing, open, kind, motionOf, field, choice, button } = setup();
    open();
    const fields = ["x", "y", "turns", "scale", "duration", "delay"];
    const visible = () => [
      ...fields.filter((key) => field(key).checkVisibility()),
      ...(choice("in").checkVisibility() ? ["to"] : []),
    ];
    expect(visible()).toEqual([]);
    expect(button("Remove").checkVisibility()).toBe(false);
    const times = ["duration", "delay"];
    const cases = [
      ["move", { type: "move", x: 100, y: 0, duration: 1 }, ["x", "y", ...times]],
      ["rotate", { type: "rotate", turns: 1, duration: 1 }, ["turns", ...times]],
      ["scale", { type: "scale", scale: 1.5, duration: 1 }, ["scale", ...times]],
      ["fade", { type: "fade", to: "in", duration: 1 }, [...times, "to"]],
      ["blink", { type: "blink", duration: 1 }, times],
      ["draw", { type: "draw", duration: 2 }, times],
    ] as const;
    for (const [value, written, shown] of cases) {
      fire(kind(), value, "change");
      expect(motionOf()).toEqual(written);
      expect(visible()).toEqual(shown);
      drawing.undo();
      expect(motionOf()).toBeUndefined();
      expect(kind().value).toBe("");
    }
  });

  it("lets a shape that is drawn go away instead, as one undo step", () => {
    const { drawing, open, motion, motionOf, shown } = setup();
    open({ type: "draw", duration: 2 });
    const visible = (value: string) =>
      [...motion().querySelectorAll<HTMLInputElement>(`input[value="${value}"]`)].find((radio) =>
        radio.checkVisibility(),
      ) as HTMLInputElement;
    expect(shown()).toContain("DrawInOutIn & out");
    expect(visible("in").checked).toBe(true);
    visible("out").click();
    expect(motionOf()).toEqual({ type: "draw", to: "out", duration: 2 });
    expect(visible("out").checked).toBe(true);
    drawing.undo();
    expect(motionOf()).toEqual({ type: "draw", duration: 2 });
    expect(visible("in").checked).toBe(true);
  });

  it("lets a shape appear, stay and go away, for as long as the field that comes with it says", () => {
    const { open, field, choice, motionOf } = setup();
    open({ type: "fade", to: "in", duration: 1 });
    expect(field("stay").checkVisibility()).toBe(false);
    choice("in-out").click();
    expect(motionOf()).toEqual({ type: "fade", to: "in-out", duration: 1 });
    expect([field("stay").checkVisibility(), field("stay").value]).toEqual([true, "1"]);
    fire(field("stay"), "2.5", "change");
    expect(motionOf()).toEqual({ type: "fade", to: "in-out", stay: 2.5, duration: 1 });
    fire(field("stay"), "-1", "change");
    expect(field("stay").value).toBe("2.5");
    choice("out").click();
    expect(field("stay").checkVisibility()).toBe(false);
  });

  it("shows the easing of each kind, and writes another as one undo step that the next kind keeps", () => {
    const { drawing, open, motion, kind, motionOf } = setup();
    const easing = () =>
      motion().querySelector('select[id$="-motion-easing"]') as HTMLSelectElement;
    open({ type: "draw", duration: 1 });
    expect(easing().value).toBe("linear");
    open({ type: "blink", duration: 1 });
    expect(easing().value).toBe("ease-in-out");
    fire(easing(), "ease-out", "change");
    expect(motionOf()).toEqual({ type: "blink", duration: 1, easing: "ease-out" });
    drawing.undo();
    expect(easing().value).toBe("ease-in-out");
    drawing.redo();
    fire(kind(), "rotate", "change");
    expect(motionOf()).toEqual({ type: "rotate", turns: 1, duration: 1, easing: "ease-out" });
  });

  it("names a morph that the page gave the shape, and has the choice of one off for another shape", () => {
    const { kind, open, field, motionOf, shown } = setup();
    const morph = () => [...kind().options].find((option) => option.textContent === "Morph");
    open({ type: "morph", d: "M0 0L50 60H0Z", duration: 2 });
    expect(kind().selectedOptions[0]?.textContent).toBe("Morph");
    expect(shown()).toContain("Duration (s)");
    fire(field("duration"), "3", "change");
    expect(motionOf()).toEqual({ type: "morph", d: "M0 0L50 60H0Z", duration: 3 });
    fire(kind(), "blink", "change");
    expect(motionOf()).toEqual({ type: "blink", duration: 3 });
    expect(morph()?.disabled).toBe(true);
  });

  it("writes each field as one undo step, and refuses what a motion cannot have", () => {
    const { drawing, open, field, choice, motionOf } = setup();
    open(LONG_MOVE);
    const steps = [
      [() => fire(field("x"), "-40", "change"), { x: -40 }],
      [() => fire(field("y"), "25.5", "change"), { y: 25.5 }],
      [() => fire(field("duration"), "2", "change"), { duration: 2 }],
      [() => fire(field("delay"), "0.5", "change"), { delay: 0.5 }],
      [() => choice("loop").click(), { repeat: "loop" }],
      [() => choice("alternate").click(), { repeat: "alternate" }],
    ] as const;
    for (const [change, written] of steps) {
      change();
      expect(motionOf()).toEqual({ ...LONG_MOVE, ...written });
      drawing.undo();
      expect(motionOf()).toEqual(LONG_MOVE);
    }
    for (const [key, value] of [
      ["duration", "0"],
      ["delay", "-1"],
    ] as const) {
      fire(field(key), value, "change");
      expect(motionOf()).toEqual(LONG_MOVE);
    }
  });

  it("keeps the times when the kind changes, and None and Remove take the motion away", () => {
    const { drawing, open, kind, button, motionOf } = setup();
    const given = { duration: 3, delay: 1, repeat: "loop" } as const;
    open({ type: "blink", ...given });
    fire(kind(), "rotate", "change");
    expect(motionOf()).toEqual({ type: "rotate", turns: 1, ...given });
    fire(kind(), "", "change");
    expect(motionOf()).toBeUndefined();
    drawing.undo();
    button("Remove").focus();
    button("Remove").click();
    expect(motionOf()).toBeUndefined();
    expect(document.activeElement).toBe(kind());
    drawing.undo();
    expect(motionOf()).toEqual({ type: "rotate", turns: 1, ...given });
  });

  it("Preview plays that shape once with nothing disabled, and ends by itself, on Escape or on a press", async () => {
    const { drawing, line, open, button, playing, play, inspector, canvas, root } = setup();
    drawing.update([{ id: line, motion: LONG_MOVE }]);
    open({ ...SHORT_MOVE, repeat: "loop" });
    button("Preview").click();
    expect(playing()).toBe("preview");
    expect(nameOf(play())).toBe("Stop");
    expect(inspector().disabled).toBe(false);
    await until(() => playing() === undefined);
    open(LONG_MOVE);
    button("Preview").click();
    press(root, "Escape");
    expect(playing()).toBeUndefined();
    button("Preview").click();
    canvas.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
    expect(playing()).toBeUndefined();
  });

  it("does not scroll the box around a narrow app when a choice below the edge gets the focus", async () => {
    const { container, drawing, root } = mountApp({ animate }, 390, 640);
    container.style.overflow = "hidden";
    drawing.update([
      { id: "a", d: "M100 100H200V200Z", style: { fillStyle: "#e03131" }, motion: LONG_MOVE },
    ]);
    drawing.select(["a"]);
    openLayers(root);
    openSettings(root);
    await laidOut();
    for (const part of root.querySelectorAll<HTMLDetailsElement>(".p2d-inspector details")) {
      part.open = true;
    }
    for (const [tab, value] of [
      ["Style", "round"],
      ["Motion", "alternate"],
    ] as const) {
      openSettings(root, tab);
      $<HTMLInputElement>(`.p2d-inspector input[type="radio"][value="${value}"]`, root).focus();
      expect(container.scrollTop).toBe(0);
    }
  });

  it("is out of sight with its sheet while a preview plays on a narrow app", async () => {
    const { drawing, root } = mountApp({ animate }, 390, 640);
    drawing.update([
      { id: "a", d: "M100 100H200V200Z", style: { fillStyle: "#e03131" }, motion: LONG_MOVE },
    ]);
    drawing.select(["a"]);
    openLayers(root);
    openSettings(root, "Motion");
    await laidOut();
    const sheet = $(".p2d-app-side", root);
    const motion = $<HTMLDetailsElement>('details[data-section="motion"]', root);
    const preview = $<HTMLButtonElement>(".p2d-inspector-actions button", motion);
    preview.click();
    expect(getComputedStyle(sheet).opacity).toBe("0");
    press(preview, "Escape");
    expect(getComputedStyle(sheet).opacity).toBe("1");
    expect(sheet.getAttribute("role")).toBe("dialog");
  });
});

describe("the keyboard alone", () => {
  it("gives a shape a motion, previews it, plays it and stops it", async () => {
    const { drawing, rect, motion, kind, field, button, motionOf, play, playing } = setup();
    drawing.select([rect]);
    (motion().querySelector("summary") as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    expect(motion().open).toBe(true);
    // a script cannot open the list of a <select> alike in every browser
    kind().focus();
    fire(kind(), "move", "change");
    field("x").focus();
    field("x").select();
    await userEvent.keyboard("250{Enter}");
    expect(motionOf()).toMatchObject({ type: "move", x: 250 });
    field("duration").focus();
    field("duration").select();
    await userEvent.keyboard("20{Enter}");
    button("Preview").focus();
    await userEvent.keyboard("{Enter}");
    expect(playing()).toBe("preview");
    await userEvent.keyboard("{Escape}");
    expect(playing()).toBeUndefined();
    play().focus();
    expect(nameOf(play())).toBe("Stop");
    await userEvent.keyboard("{Enter}");
    expect(nameOf(play())).toBe("Play");
    expect(document.activeElement).toBe(play());
    await userEvent.keyboard("{Enter}");
    expect(nameOf(play())).toBe("Stop");
  });
});

describe("the files", () => {
  it("are an SVG that moves when a shape has a motion, and a PNG at rest", async () => {
    const files: ExportedFile[] = [];
    const { drawing, rect, root } = setup({
      onExport: (file) => {
        files.push(file);
      },
    });
    const save = async (format: "svg" | "png") => {
      const count = files.length;
      await exportAs(root, format);
      await until(() => files.length > count);
      return files.at(-1) as ExportedFile;
    };
    expect(await (await save("svg")).blob.text()).toBe(drawing.toSVG({ precision: 2 }));
    drawing.update([{ id: rect, motion: LONG_MOVE }]);
    const moving = await (await save("svg")).blob.text();
    expect(moving).toContain("<animate");
    expect(moving).toContain("prefers-reduced-motion");
    expect((await save("png")).blob.type).toBe("image/png");
  });

  it("are the svg of the dialog too", async () => {
    const result = openDrawingAppDialog({ animate, width: 800, height: 600 });
    const dialog = await eventually(() => {
      const found = document.querySelector<HTMLDialogElement>("dialog.p2d-dialog");
      if (!found) throw new Error("the dialog is not open yet");
      return found;
    });
    expect(dialog.querySelector(".p2d-play")).not.toBeNull();
    const canvas = $<HTMLCanvasElement>(".p2d-app-canvas", dialog);
    canvas.setPointerCapture = () => {};
    dragOn(canvas, LINE);
    openLayers(dialog);
    $<HTMLButtonElement>('.p2d-tool[data-tool="select"] .p2d-tool-face', dialog).click();
    press(dialog.querySelector(".p2d-app") as HTMLElement, "a", { ctrlKey: true });
    fire($<HTMLSelectElement>('details[data-section="motion"] select', dialog), "blink", "change");
    $<HTMLButtonElement>(".p2d-inspector-actions button", dialog).click();
    press($(".p2d-play button", dialog), "Escape");
    expect(dialog.open).toBe(true);
    $<HTMLButtonElement>(".p2d-dialog-done", dialog).click();
    expect((await result)?.svg).toContain("<animate");
  });
});

describe("Motion, Play and axe-core", () => {
  for (const [name, lang, words] of [
    ["light", "en", ["Stop", "Motion", "Kind"]],
    ["dark", "ja", ["停止", "動き", "種類"]],
  ] as const) {
    it(`has no accessibility problems: ${name}, ${lang}`, async () => {
      const { container, open, kind, play, motion, shown } = setup({ theme: name, lang });
      theme(container, name);
      container.style.color = name === "dark" ? "#e6e8eb" : "#1f2328";
      open(LONG_MOVE);
      expect([nameOf(play()), motion().querySelector("summary")?.textContent, shown()[0]]).toEqual(
        words,
      );
      for (const value of ["move", "rotate", "scale", "fade", "blink", "draw"]) {
        fire(kind(), value, "change");
        expect(await axeViolations(container)).toEqual([]);
      }
      play().click();
      expect(await axeViolations(container)).toEqual([]);
    });
  }
});
// 時間を測るための一時的な行
