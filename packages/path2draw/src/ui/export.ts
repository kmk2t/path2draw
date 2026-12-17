import type { Drawing } from "../index.ts";
import type { ExportedFile } from "../publicInterface.ts";
import { mountButtons } from "./buttons.ts";
import type { Editor } from "./editor.ts";
import { bindMenuKeys, bindPopup, hidePopup } from "./popup.ts";
import { createSvgIcon } from "./svg.ts";
import type { Part } from "./toolbar.ts";

export type { ExportedFile };

/**
 * The options of {@link mountExport}.
 */
export interface ExportOptions {
  fileName?: string;
  /** The formats to offer in the Download menu (or as a single button when one is passed). The default is `["svg", "png"]`. */
  formats?: readonly ("svg" | "png")[];
  onExport?: (file: ExportedFile) => void | Promise<void>;
  /** The picture under the lines: the PNG is the background, white, the picture and the lines, one pixel per drawing unit. */
  backgroundImage?: CanvasImageSource | undefined;
}

/**
 * What is under the lines with a `backgroundImage`, both on the screen and in the PNG: white, then
 * the picture as large as the drawing. It covers the `background` of the drawing.
 */
export function paintPicture(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  picture: CanvasImageSource,
  width: number,
  height: number,
): void {
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(picture, 0, 0, width, height);
}

export function drawingPng(drawing: Drawing, picture?: CanvasImageSource): Promise<Blob> {
  if (!picture) return drawing.toBlob({ scale: 2 });
  return drawing.toBlob({
    beforeDraw: (ctx) => paintPicture(ctx, picture, drawing.width, drawing.height),
  });
}

function download({ blob, fileName }: ExportedFile): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const DOWNLOAD_ICON = () => createSvgIcon("M12 4v11M7 11l5 5 5-5M5 20h14");

let menus = 0;

/**
 * Adds to the container what downloads the drawing: as an SVG file (coordinates rounded to 2
 * digits) or as a PNG file (twice the pixels of the drawing; with `backgroundImage`, the
 * background, white, the picture and the lines at one pixel per drawing unit). With two formats it is one button that
 * opens a menu of them; with one format it is a button that downloads at once. It is disabled
 * while there is no shape, while a file is being made, and while the editor is disabled.
 */
export function mountExport(
  container: HTMLElement,
  editor: Editor,
  options: ExportOptions = {},
): Part {
  const {
    fileName = "drawing",
    formats = ["svg", "png"],
    onExport = download,
    backgroundImage,
  } = options;
  const { drawing, labels } = editor;
  let busy = false;
  let sync = () => {};
  const nameOf = (format: "svg" | "png") =>
    format === "svg" ? labels.downloadSvg : labels.downloadPng;
  const disabled = () => busy || drawing.shapes.length === 0;
  const save = async (format: "svg" | "png") => {
    if (busy) return;
    busy = true;
    sync();
    try {
      const blob =
        format === "svg"
          ? new Blob([drawing.toSVG({ precision: 2 })], { type: "image/svg+xml" })
          : await drawingPng(drawing, backgroundImage);
      await onExport({ format, blob, fileName: `${fileName}.${format}` });
    } catch (error) {
      console.error(error);
    } finally {
      busy = false;
      sync();
    }
  };

  if (formats.length < 2) {
    const part = mountButtons(container, editor, {
      kind: "export",
      legend: labels.download,
      buttons: formats.map((format) => ({
        name: nameOf(format),
        text: format.toUpperCase(),
        disabled,
        click: () => save(format),
      })),
    });
    sync = part.sync;
    return part;
  }

  const part = mountButtons(container, editor, {
    kind: "export",
    legend: labels.download,
    buttons: [{ name: labels.download, icon: DOWNLOAD_ICON, disabled, click() {} }],
  });
  const trigger = part.element.querySelector("button") as HTMLButtonElement;
  trigger.setAttribute("aria-haspopup", "menu");
  const caret = document.createElement("span");
  caret.className = "p2d-caret";
  caret.setAttribute("aria-hidden", "true");
  caret.textContent = "▾";
  trigger.append(caret);

  const menu = document.createElement("div");
  menu.className = "p2d-menu p2d-export-menu";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", labels.download);
  for (const format of formats) {
    const item = document.createElement("button");
    item.type = "button";
    item.value = format;
    item.tabIndex = -1;
    item.setAttribute("role", "menuitem");
    item.textContent = nameOf(format);
    menu.append(item);
  }
  trigger.after(menu);

  const enter = () => menu.querySelector("button")?.focus();
  bindPopup(trigger, menu, `p2d-export-${++menus}`, enter);
  bindMenuKeys(trigger, menu, enter);
  menu.addEventListener("click", (event) => {
    const item = event.target instanceof Element ? event.target.closest("button") : null;
    if (!item || (item.value !== "svg" && item.value !== "png")) return;
    hidePopup(menu);
    trigger.focus();
    void save(item.value);
  });

  const syncItems = () => {
    for (const item of menu.querySelectorAll("button")) {
      item.disabled = editor.disabled || disabled();
    }
  };
  sync = () => {
    part.sync();
    syncItems();
  };
  const stop = editor.watch(syncItems);
  return {
    element: part.element,
    destroy() {
      stop();
      part.destroy();
    },
  };
}
