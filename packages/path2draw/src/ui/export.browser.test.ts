import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { stubEncoder } from "../../testing/encoder.ts";
import { axeViolations, box, drag, later, setupDrawing } from "../../testing/ui.ts";
// colocation-ignore: the files are made from a real drawing (its SVG, PNG and JSON)
import { draw } from "../index.ts";
// colocation-ignore: the button follows the disabled state of a real editor
import { createEditor, type EditorOptions } from "./editor.ts";
import { mountExport } from "./export.ts";
// colocation-ignore: the editor needs the real tools to draw the lines that are exported
import { allTools } from "./tools.ts";

const LINE: [number, number][] = [
  [100, 100],
  [200, 150],
  [300, 300],
];

interface Download {
  name: string;
  blob: Blob;
}

function setup(
  options: Partial<EditorOptions> = {},
  partOptions: Parameters<typeof mountExport>[2] = {},
) {
  const { canvas, drawing } = setupDrawing(draw);
  const editor = createEditor(drawing, { tools: allTools(), ...options });
  const container = box();
  const part = mountExport(container, editor, partOptions);
  later(() => {
    part.destroy();
    editor.destroy();
  });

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

  const buttons = () => [...part.element.querySelectorAll("button")];
  const button = (name: string) =>
    buttons().find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name)!;
  const trigger = () => button(editor.labels.download);
  const menu = () => part.element.querySelector<HTMLElement>(".p2d-menu")!;
  const items = () => [...menu().querySelectorAll("button")];
  const pick = async (name: string) => {
    await userEvent.click(trigger());
    await userEvent.click(button(name));
  };
  return {
    canvas,
    drawing,
    editor,
    container,
    part,
    button,
    trigger,
    menu,
    items,
    pick,
    downloads,
    revokeObjectURL,
  };
}

describe("mountExport", () => {
  it("adds one Download button that opens a menu of SVG and PNG, disabled while there is no shape", () => {
    const { container, part, trigger, menu, items } = setup();
    expect(part.element.parentElement).toBe(container);
    expect(part.element.getAttribute("role")).toBe("group");
    expect(part.element.getAttribute("aria-label")).toBe("Download");
    expect(part.element.querySelectorAll(":scope > button")).toHaveLength(1);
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

  it("is enabled by a shape, and disabled again when the drawing is empty or the editor is disabled", () => {
    const { canvas, drawing, editor, trigger } = setup();
    drag(canvas, LINE);
    expect(trigger().disabled).toBe(false);
    editor.disabled = true;
    expect(trigger().disabled).toBe(true);
    editor.disabled = false;
    drawing.clear();
    expect(trigger().disabled).toBe(true);
  });

  it("opens the menu on a press, and a press on a format downloads, closes it and gives the focus back", async () => {
    const { canvas, trigger, menu, button, downloads } = setup();
    drag(canvas, LINE);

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
    const { canvas, trigger, menu, button, downloads } = setup();
    drag(canvas, LINE);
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
    const { canvas, drawing, pick, downloads } = setup();
    drag(canvas, LINE);

    await pick("Download as SVG");

    expect(downloads).toHaveLength(1);
    expect(downloads[0]?.name).toBe("drawing.svg");
    expect(downloads[0]?.blob.type).toBe("image/svg+xml");
    expect(await downloads[0]?.blob.text()).toBe(drawing.toSVG({ precision: 2 }));
  });

  it("downloads a PNG file named drawing.png with twice the pixels of the drawing", async () => {
    const { canvas, drawing, pick, downloads } = setup();
    drag(canvas, LINE);
    const encoded = stubEncoder();

    await pick("Download as PNG");
    await vi.waitFor(() => expect(downloads).toHaveLength(1));

    expect(downloads[0]?.name).toBe("drawing.png");
    const [png] = encoded;
    expect([png?.type, png?.raster.width, png?.raster.height]).toEqual([
      "image/png",
      drawing.width * 2,
      drawing.height * 2,
    ]);
    expect(downloads[0]?.blob).toBe(png?.blob);
  });

  it("takes the file name and the formats from the options: one format is a button that downloads at once", async () => {
    const { canvas, part, button, downloads } = setup({}, { fileName: "my-art", formats: ["svg"] });
    expect([...part.element.querySelectorAll("button")]).toHaveLength(1);
    expect(button("Download as SVG").textContent).toBe("SVG");
    expect(button("Download as SVG").hasAttribute("aria-haspopup")).toBe(false);
    expect(part.element.querySelector(".p2d-menu")).toBeNull();
    drag(canvas, LINE);

    await userEvent.click(button("Download as SVG"));

    expect(downloads[0]?.name).toBe("my-art.svg");
  });

  it("gives PNG first in the menu when the formats say so", () => {
    const { items } = setup({}, { formats: ["png", "svg"] });
    expect(items().map((b) => b.textContent)).toEqual(["Download as PNG", "Download as SVG"]);
  });

  it("revokes the object URL a second after the download", () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const { canvas, button, revokeObjectURL } = setup();
      drag(canvas, LINE);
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

  it("uses the words of the editor", () => {
    const { part, trigger, items } = setup({ lang: "ja" });
    expect(part.element.getAttribute("aria-label")).toBe("書き出し");
    expect(trigger().title).toBe("書き出し");
    expect(items().map((b) => b.textContent)).toEqual(["SVG で書き出す", "PNG で書き出す"]);
  });

  it("has no accessibility problems that axe-core finds, light or dark, enabled or disabled", async () => {
    for (const theme of ["light", "dark"]) {
      const { canvas, editor, container, trigger } = setup();
      drag(canvas, LINE);
      container.dataset.p2dTheme = theme;
      container.style.background = theme === "dark" ? "#15171a" : "#ffffff";
      expect(await axeViolations(container)).toEqual([]);
      await userEvent.click(trigger());
      expect(await axeViolations(container)).toEqual([]);
      await userEvent.keyboard("{Escape}");
      editor.disabled = true;
      expect(await axeViolations(container)).toEqual([]);
    }
  });

  it("restores button state without unhandledrejection when onExport or PNG encoding fails", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (e: PromiseRejectionEvent) => unhandled.push(e.reason);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    window.addEventListener("unhandledrejection", onUnhandled);
    try {
      const onExport = vi.fn(async () => {
        throw new Error("upload failed");
      });
      const menuCase = setup({}, { onExport });
      drag(menuCase.canvas, LINE);
      await menuCase.pick("Download as SVG");
      await vi.waitFor(() => expect(onExport).toHaveBeenCalledTimes(1));
      await vi.waitFor(() => expect(menuCase.trigger().disabled).toBe(false));
      expect(unhandled).toEqual([]);

      const offscreen = vi
        .spyOn(OffscreenCanvas.prototype, "convertToBlob")
        .mockRejectedValue(new Error("encode failed"));
      const dom = vi
        .spyOn(HTMLCanvasElement.prototype, "toBlob")
        .mockImplementation((cb) => queueMicrotask(() => cb(null)));
      try {
        const singleCase = setup({}, { formats: ["png"] });
        drag(singleCase.canvas, LINE);
        const pngBtn = singleCase.button("Download as PNG");
        await userEvent.click(pngBtn);
        await vi.waitFor(() => expect(pngBtn.disabled).toBe(false));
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
