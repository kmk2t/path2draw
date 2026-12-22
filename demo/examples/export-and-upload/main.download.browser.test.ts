import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { drawLine, mountApp } from "../../testing/app-pages.ts";
import { stubEncoder } from "../../testing/encoder.ts";
import "../../testing/page.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

interface Download {
  name: string;
  blob: Blob;
}

function setup(options: DrawingAppOptions = {}) {
  const mounted = mountApp(options);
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
  const trigger = () => button("Download");
  const menu = () => part.querySelector<HTMLElement>(".p2d-menu") as HTMLElement;
  const items = () => [...menu().querySelectorAll("button")];
  const pick = async (name: string) => {
    await userEvent.click(trigger());
    await userEvent.click(button(name));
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
  it("is one Download button that opens a menu of SVG and PNG, disabled while there is no shape", () => {
    const { container, part, trigger, menu, items } = setup();
    expect(container.contains(part)).toBe(true);
    expect(part.getAttribute("role")).toBe("group");
    expect(part.getAttribute("aria-label")).toBe("Download");
    expect(part.querySelectorAll(":scope > button")).toHaveLength(1);
    expect(trigger().title).toBe("Download");
    expect(trigger().getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(trigger().disabled).toBe(true);
    expect(trigger().nextElementSibling).toBe(menu());
    expect(menu().getAttribute("role")).toBe("menu");
    expect(menu().getAttribute("aria-label")).toBe("Download");
    expect(menu().checkVisibility()).toBe(false);
    expect(items().map((b) => [b.getAttribute("role"), b.textContent])).toEqual([
      ["menuitem", "Download as SVG"],
      ["menuitem", "Download as PNG"],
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

  it("opens the menu on a press, and a press on a format downloads, closes it and gives the focus back", async () => {
    const { drawOne, trigger, menu, button, downloads } = setup();
    drawOne();

    await userEvent.click(trigger());
    expect(menu().matches(":popover-open")).toBe(true);
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(button("Download as SVG"));

    await userEvent.click(button("Download as SVG"));
    expect(menu().matches(":popover-open")).toBe(false);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger());
    expect(downloads.map((d) => d.name)).toEqual(["drawing.svg"]);
  });

  it("moves in the menu with the arrow keys, Home and End, and Escape closes it", async () => {
    const { drawOne, trigger, menu, button, downloads } = setup();
    drawOne();
    trigger().focus();

    await userEvent.keyboard("{ArrowDown}");
    expect(menu().matches(":popover-open")).toBe(true);
    expect(document.activeElement).toBe(button("Download as SVG"));
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(button("Download as PNG"));
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(button("Download as SVG"));
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(button("Download as PNG"));
    await userEvent.keyboard("{Home}");
    expect(document.activeElement).toBe(button("Download as SVG"));

    await userEvent.keyboard("{Escape}");
    expect(menu().matches(":popover-open")).toBe(false);
    expect(document.activeElement).toBe(trigger());
    expect(downloads).toEqual([]);
  });

  it("downloads an SVG file named drawing.svg", async () => {
    const { app, drawOne, pick, downloads } = setup();
    drawOne();

    await pick("Download as SVG");

    expect(downloads).toHaveLength(1);
    expect(downloads[0]?.name).toBe("drawing.svg");
    expect(downloads[0]?.blob.type).toBe("image/svg+xml");
    expect(await downloads[0]?.blob.text()).toBe(app.drawing.toSVG({ precision: 2 }));
  });

  it("downloads a PNG file named drawing.png with twice the pixels of the drawing", async () => {
    const { app, drawOne, pick, downloads } = setup({ width: 400, height: 300 });
    drawOne();
    const encoded = stubEncoder();

    await pick("Download as PNG");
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

  it("takes the file name and the formats from the options: one format is a button that downloads at once", async () => {
    const { part, drawOne, button, downloads } = setup({ fileName: "my-art", export: ["svg"] });
    expect(part.querySelectorAll("button")).toHaveLength(1);
    expect(button("Download as SVG").textContent).toBe("SVG");
    expect(button("Download as SVG").hasAttribute("aria-haspopup")).toBe(false);
    expect(part.querySelector(".p2d-menu")).toBeNull();
    drawOne();

    await userEvent.click(button("Download as SVG"));

    expect(downloads[0]?.name).toBe("my-art.svg");
  });

  it("gives PNG first in the menu when the formats say so", () => {
    const { items } = setup({ export: ["png", "svg"] });
    expect(items().map((b) => b.textContent)).toEqual(["Download as PNG", "Download as SVG"]);
  });

  it("leaves the control out with export: false", () => {
    const { container } = mountApp({ export: false });
    expect(container.querySelector(".p2d-export")).toBeNull();
  });

  it("revokes the object URL a second after the download", () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const { drawOne, button, revokeObjectURL } = setup();
      drawOne();
      button("Download as SVG").click();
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
    expect(part.getAttribute("aria-label")).toBe("書き出し");
    expect(part.querySelector("button")?.title).toBe("書き出し");
    expect(items().map((b) => b.textContent)).toEqual(["SVG で書き出す", "PNG で書き出す"]);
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
      await menuCase.pick("Download as SVG");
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
        const pngBtn = singleCase.button("Download as PNG");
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
