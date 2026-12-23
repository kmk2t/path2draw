import { describe, expect, it } from "vitest";
import { cdp, server, userEvent } from "vitest/browser";
import { fire, setup, typeInto } from "../../testing/app-inspector-fields.ts";
import { theme } from "../../testing/app-layers-mount.ts";
import { frames } from "../../testing/page.ts";
import { addShape } from "../../testing/shapes.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

const axeCases =
  server.browser === "chromium"
    ? ([
        ["light", undefined],
        ["light", "ja"],
        ["dark", undefined],
        ["dark", "ja"],
      ] as const)
    : ([
        ["light", undefined],
        ["dark", "ja"],
      ] as const);

describe("the details of the selected shape and axe-core", () => {
  it("finds no accessibility problems in the details of a color, unfolded, light or dark, in English or Japanese", async () => {
    for (const [name, lang] of [
      ["light", undefined],
      ["dark", "ja"],
    ] as const) {
      const { drawing, line, inspector, container, text } = setup({
        theme: name,
        ...(lang ? { lang } : {}),
      });
      theme(container, name);
      container.style.color = name === "dark" ? "#e6e8eb" : "#1f2328";
      drawing.select([line]);
      for (const m of inspector().querySelectorAll<HTMLDetailsElement>(".p2d-color-more"))
        m.open = true;
      await frames();
      expect(await axeViolations(container)).toEqual([]);
      await typeInto(text(0), "nope{Enter}");
      const hex = inspector().querySelector<HTMLInputElement>('.p2d-color-more input[type="text"]');
      if (hex) fire(hex, "nope", "change");
      expect(await axeViolations(container)).toEqual([]);
    }
  });

  for (const [name, lang] of axeCases) {
    it(`has no accessibility problems that axe-core finds, open, wrong and disabled: ${name}, ${lang ?? "en"}`, async () => {
      const {
        app,
        drawing,
        rect,
        line,
        container,
        details,
        styleDetails,
        geometry,
        dashText,
        textarea,
        text,
        noneOf,
      } = setup({ theme: name, ...(lang ? { lang } : {}) });
      theme(container, name);
      drawing.select([line]);
      expect(noneOf(0).disabled).toBe(true);
      fire(text(0), "", "change");
      expect(text(0).getAttribute("aria-invalid")).toBe("true");
      expect(await axeViolations(container)).toEqual([]);
      for (const d of [
        "M50 400C100 300 150 500 200 400Q250 300 300 400",
        "M10 10A20 10 0 0 1 60 40",
      ]) {
        drawing.select([addShape(drawing, d, { strokeStyle: "#000" })]);
        details().open = true;
        (details().querySelector("details") as HTMLDetailsElement).open = true;
        expect(await axeViolations(container)).toEqual([]);
      }
      drawing.select([rect]);
      details().open = true;
      styleDetails().open = true;
      geometry().open = true;
      fire(dashText(), "1 x", "change");
      expect(dashText().getAttribute("aria-invalid")).toBe("true");
      // set without userEvent: Firefox crashes when axe runs after userEvent typed into a field
      fire(textarea(), "M1 1L2 x", "input");
      fire(text(0), "reddish", "change");
      expect(text(0).getAttribute("aria-invalid")).toBe("true");
      await eventually(() => expect(textarea().getAttribute("aria-invalid")).toBe("true"));
      expect(await axeViolations(container)).toEqual([]);
      app.disabled = true;
      expect(await axeViolations(container)).toEqual([]);
    });
  }
});

describe("the details of the selected shape on an infinite canvas", () => {
  it("scroll in their panel when all of them are open, instead of going on past its end", () => {
    const { drawing, line, inspector } = setup({ width: undefined, height: undefined });
    drawing.select([line]);
    for (const part of inspector().querySelectorAll("details")) part.open = true;
    expect(inspector().scrollHeight).toBeGreaterThan(inspector().clientHeight + 50);
    inspector().scrollTop = 50;
    expect(inspector().scrollTop).toBe(50);
    const { left, bottom } = inspector().getBoundingClientRect();
    expect(inspector().contains(document.elementFromPoint(left + 20, bottom + 20))).toBe(false);
  });
});

describe("the details of the selected shape in a disabled app", () => {
  it("can be scrolled with the keyboard", async () => {
    const { app, drawing, line, inspector, details, styleDetails, geometry } = setup();
    drawing.select([line]);
    for (const section of [details(), styleDetails(), geometry()]) section.open = true;
    expect(inspector().scrollHeight).toBeGreaterThan(inspector().clientHeight);
    const panel = inspector().closest<HTMLElement>(".p2d-layers")!;
    app.disabled = true;
    panel.focus();
    expect(document.activeElement).toBe(panel);
    await userEvent.keyboard("{PageDown}");
    await eventually(() => expect(panel.scrollTop).toBeGreaterThan(0));
    app.disabled = false;
    expect(panel.hasAttribute("tabindex")).toBe(false);
  });
});

describe.runIf(server.browser === "chromium")("in forced colors (Windows high contrast)", () => {
  const emulate = (value: "active" | "none") =>
    cdp().send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value }] });

  it("keeps the slider and the disabled None box visible and tells the fields apart", async () => {
    await emulate("active");
    later(() => void emulate("none"));
    const { drawing, line, opacity, noneOf, text } = setup();
    drawing.select([line]);
    const range = getComputedStyle(opacity());
    expect(opacity().checkVisibility()).toBe(true);
    expect(Number.parseFloat(range.height)).toBeGreaterThanOrEqual(32);
    expect(noneOf(0).disabled).toBe(true);
    expect(noneOf(0).checkVisibility()).toBe(true);
    expect(getComputedStyle(text(0)).borderTopStyle).toBe("solid");
    opacity().focus();
    expect(getComputedStyle(opacity()).outlineStyle).not.toBe("none");
  });
});
