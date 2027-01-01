import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { drawLine, mountApp, saveSvgButton } from "../../app-pages.ts";
import { stubEncoder } from "../../encoder.ts";
import "../../page.ts";
import { axeViolations, later } from "../../ui.ts";
import { eventually } from "../../wait.ts";

interface Download {
  name: string;
  blob: Blob;
}

function setup(options: DrawingAppOptions = {}) {
  const mounted = mountApp({ export: ["png", "svg"], ...options });
  const part = mounted.container.querySelector<HTMLElement>(".p2d-export") as HTMLElement;

  const downloads: Download[] = [];
  const blobs = new Map<string, Blob>();
  const createObjectURL = vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    const url = `blob:test/${blobs.size}`;
    blobs.set(url, blob as Blob);
    return url;
  });
  const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push({ name: this.download, blob: blobs.get(this.href) as Blob });
  });
  later(() => {
    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
    click.mockRestore();
  });

  const buttons = () => [...part.querySelectorAll("button")];
  const button = (name: string) =>
    buttons().find(
      (b) => (b.getAttribute("aria-label") ?? b.textContent) === name,
    ) as HTMLButtonElement;
  const trigger = () => button("Save");
  const menu = () => part.querySelector<HTMLElement>(".p2d-menu") as HTMLElement;
  const items = () => [...menu().querySelectorAll("button")];
  const pick = async (name: string) => {
    await userEvent.click(trigger());
    await userEvent.click(button(name));
    if (name.includes("SVG")) await userEvent.click(saveSvgButton(part));
  };
  const drawOne = () => drawLine(mounted.canvas);
  return {
    ...mounted,
    part,
    button,
    trigger,
    menu,
    items,
    pick,
    downloads,
    revokeObjectURL,
    drawOne,
  };
}

describe("the Download control of the app", () => {
  it("is one Download button that opens a menu of PNG and SVG, disabled while there is no shape", () => {
    const { container, part, trigger, menu, items } = setup();
    expect(container.contains(part)).toBe(true);
    expect(part.getAttribute("role")).toBe("group");
    expect(part.getAttribute("aria-label")).toBe("Save");
    expect(part.querySelectorAll(":scope > button")).toHaveLength(1);
    expect(trigger().title).toBe("Save");
    expect(trigger().getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(trigger().disabled).toBe(true);
    expect(trigger().nextElementSibling).toBe(menu());
    expect(menu().getAttribute("role")).toBe("menu");
    expect(menu().getAttribute("aria-label")).toBe("Save");
    expect(menu().checkVisibility()).toBe(false);
    expect(items().map((b) => [b.getAttribute("role"), b.textContent])).toEqual([
      ["menuitem", "Save as PNG image"],
      ["menuitem", "Save as SVG (sharp at any size)"],
    ]);
  });

  it("is enabled by a shape, and disabled again when the drawing is empty or the app is disabled", () => {
    const { app, drawOne, trigger } = setup();
    drawOne();
    expect(trigger().disabled).toBe(false);
    app.disabled = true;
    expect(trigger().disabled).toBe(true);
    app.disabled = false;
    app.drawing.remove(app.drawing.shapes.map((s) => s.id));
    expect(trigger().disabled).toBe(true);
  });

  it("opens the menu on a press, and Save as SVG asks how it is to be, downloads, and gives the focus back", async () => {
    const { drawOne, part, trigger, menu, button, downloads } = setup();
    drawOne();

    await userEvent.click(trigger());
    expect(menu().matches(":popover-open")).toBe(true);
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(button("Save as PNG image"));

    await userEvent.click(button("Save as SVG (sharp at any size)"));
    expect(menu().matches(":popover-open")).toBe(false);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    const panel = part.querySelector(".p2d-svg-panel") as HTMLElement;
    await eventually(() => expect(panel.contains(document.activeElement)).toBe(true));
    expect(panel.matches(":popover-open")).toBe(true);
    expect(downloads).toEqual([]);

    await userEvent.click(saveSvgButton(part));
    expect(panel.matches(":popover-open")).toBe(false);
    expect(document.activeElement).toBe(trigger());
    expect(downloads.map((d) => d.name)).toEqual(["drawing.svg"]);
  });

  it("moves in the menu with the arrow keys, Home and End, and Escape closes it", async () => {
    const { drawOne, trigger, menu, button, downloads } = setup();
    drawOne();
    trigger().focus();

    await userEvent.keyboard("{ArrowDown}");
    expect(menu().matches(":popover-open")).toBe(true);
    expect(document.activeElement).toBe(button("Save as PNG image"));
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(button("Save as SVG (sharp at any size)"));
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(button("Save as PNG image"));
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(button("Save as SVG (sharp at any size)"));
    await userEvent.keyboard("{Home}");
    expect(document.activeElement).toBe(button("Save as PNG image"));

    await userEvent.keyboard("{Escape}");
    expect(menu().matches(":popover-open")).toBe(false);
    expect(document.activeElement).toBe(trigger());
    expect(downloads).toEqual([]);
  });

  it("downloads an SVG file named drawing.svg", async () => {
    const { app, drawOne, pick, downloads } = setup();
    drawOne();

    await pick("Save as SVG (sharp at any size)");

    expect(downloads).toHaveLength(1);
    expect(downloads[0]?.name).toBe("drawing.svg");
    expect(downloads[0]?.blob.type).toBe("image/svg+xml");
    expect(await downloads[0]?.blob.text()).toBe(app.drawing.toSVG({ precision: 2 }));
  });

  it("downloads a PNG file named drawing.png with twice the pixels of the drawing", async () => {
    const { app, drawOne, pick, downloads } = setup({ width: 400, height: 300 });
    drawOne();
    const encoded = stubEncoder();

    await pick("Save as PNG image");
    await eventually(() => expect(downloads).toHaveLength(1));

    expect(downloads[0]?.name).toBe("drawing.png");
    const [png] = encoded;
    expect([png?.type, png?.raster.width, png?.raster.height]).toEqual([
      "image/png",
      app.drawing.width * 2,
      app.drawing.height * 2,
    ]);
    expect(downloads[0]?.blob).toBe(png?.blob);
  });

  it("takes the file name and the formats from the options: one format is a button of its own", async () => {
    const { part, drawOne, button, downloads } = setup({ fileName: "my-art", export: ["svg"] });
    expect(part.querySelectorAll(":scope > button")).toHaveLength(1);
    expect(button("Save as SVG (sharp at any size)").textContent).toBe("SVG");
    expect(button("Save as SVG (sharp at any size)").getAttribute("aria-haspopup")).toBe("dialog");
    expect(part.querySelector(".p2d-menu")).toBeNull();
    drawOne();

    await userEvent.click(button("Save as SVG (sharp at any size)"));
    expect(downloads).toEqual([]);
    await userEvent.click(saveSvgButton(part));

    expect(downloads[0]?.name).toBe("my-art.svg");
  });

  it("gives SVG first in the menu when the formats say so", () => {
    const { items } = setup({ export: ["svg", "png"] });
    expect(items().map((b) => b.textContent)).toEqual([
      "Save as SVG (sharp at any size)",
      "Save as PNG image",
    ]);
  });

  it("leaves the control out with export: false", () => {
    const { container } = mountApp({ export: false });
    expect(container.querySelector(".p2d-export")).toBeNull();
  });

  it("revokes the object URL a second after the download", () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const { drawOne, part, revokeObjectURL } = setup();
      drawOne();
      saveSvgButton(part).click();
      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(999);
      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:test/0");
    } finally {
      vi.useRealTimers();
    }
  });

  it("uses the words of the language", () => {
    const { part, items } = setup({ lang: "ja" });
    expect(part.getAttribute("aria-label")).toBe("保存");
    expect(part.querySelector("button")?.title).toBe("保存");
    expect(items().map((b) => b.textContent)).toEqual([
      "PNG 画像で保存",
      "SVG で保存（拡大してもきれい）",
    ]);
  });

  it("puts what a name says in brackets on a quiet second line, and keeps the name as written", async () => {
    const { items, drawOne, trigger } = setup();
    drawOne();
    await userEvent.click(trigger());
    const [png, svg] = items();
    expect(png?.querySelector(".p2d-menu-hint")).toBeNull();
    const hint = svg?.querySelector<HTMLElement>(".p2d-menu-hint") as HTMLElement;
    const name = hint.previousElementSibling as HTMLElement;
    expect(svg?.textContent).toBe("Save as SVG (sharp at any size)");
    expect(name.textContent).toBe("Save as SVG");
    expect(hint.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      name.getBoundingClientRect().bottom,
    );
    expect(getComputedStyle(hint).color).not.toBe(getComputedStyle(name).color);
    expect(parseFloat(getComputedStyle(hint).fontSize)).toBeLessThan(
      parseFloat(getComputedStyle(name).fontSize),
    );
    // The brackets are there for a screen reader, and take no room
    for (const bracket of hint.querySelectorAll<HTMLElement>("span")) {
      expect(bracket.getBoundingClientRect().width).toBeLessThanOrEqual(1);
    }
  });

  it("leaves a name of the page's own without brackets on one line", async () => {
    const { items, drawOne, trigger } = setup({ labels: { downloadSvg: "Vector file" } });
    drawOne();
    await userEvent.click(trigger());
    expect(items()[1]?.querySelector(".p2d-menu-hint")).toBeNull();
    expect(items()[1]?.textContent).toBe("Vector file");
  });

  it.each(["light", "dark"] as const)(
    "has no accessibility problems that axe-core finds, %s, enabled, open or disabled",
    async (theme) => {
      const { app, container, part, drawOne, trigger } = setup({ theme });
      drawOne();
      container.style.background = theme === "dark" ? "#15171a" : "#ffffff";
      expect(await axeViolations(part)).toEqual([]);
      await userEvent.click(trigger());
      expect(await axeViolations(part)).toEqual([]);
      await userEvent.keyboard("{Escape}");
      app.disabled = true;
      expect(await axeViolations(part)).toEqual([]);
    },
  );

  it("restores button state without unhandledrejection when onExport or PNG encoding fails", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (e: PromiseRejectionEvent) => unhandled.push(e.reason);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    window.addEventListener("unhandledrejection", onUnhandled);
    try {
      const onExport = vi.fn(async () => {
        throw new Error("upload failed");
      });
      const menuCase = setup({ onExport });
      menuCase.drawOne();
      await menuCase.pick("Save as SVG (sharp at any size)");
      await eventually(() => expect(onExport).toHaveBeenCalledTimes(1));
      await eventually(() => expect(menuCase.trigger().disabled).toBe(false));
      expect(unhandled).toEqual([]);
      menuCase.container.remove();

      const offscreen = vi
        .spyOn(OffscreenCanvas.prototype, "convertToBlob")
        .mockRejectedValue(new Error("encode failed"));
      const dom = vi
        .spyOn(HTMLCanvasElement.prototype, "toBlob")
        .mockImplementation((cb) => queueMicrotask(() => cb(null)));
      try {
        const singleCase = setup({ export: ["png"] });
        singleCase.drawOne();
        const pngBtn = singleCase.button("Save as PNG image");
        await userEvent.click(pngBtn);
        await eventually(() => expect(pngBtn.disabled).toBe(false));
        expect(unhandled).toEqual([]);
      } finally {
        offscreen.mockRestore();
        dom.mockRestore();
      }
    } finally {
      consoleError.mockRestore();
      window.removeEventListener("unhandledrejection", onUnhandled);
    }
  });
});
// 時間を測るための一時的な行
