import type { Drawing } from "../index.ts";
import type { DrawingAppOptions, ExportedFile } from "../publicInterface.ts";
import { type ButtonSpec, mountButtons } from "./buttons.ts";
import { el } from "./color-control.ts";
import type { Editor } from "./editor.ts";
import { bindMenuKeys, bindMenuLetters, bindPopup, hidePopup, isPopupOpen } from "./popup.ts";
import { createSvgIcon, setIcon } from "./svg.ts";
import { createSvgSettings } from "./svg-settings.ts";
import type { Part } from "./toolbar.ts";

export type { ExportedFile };

/**
 * The options of {@link mountExport}.
 */
export interface ExportOptions {
  fileName: string;
  outputs: readonly Output[];
  onExport?: ((file: ExportedFile) => void | Promise<void>) | undefined;
  animate?: DrawingAppOptions["animate"];
  say?: (message: string) => void;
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

export type Output = "copy" | "share" | "png" | "svg";

export const OUTPUTS: readonly Output[] = ["copy", "share", "png", "svg"];

const pngFile = (parts: BlobPart[], fileName: string): File =>
  new File(parts, `${fileName}.png`, { type: "image/png" });

export const possibleOutputs = (outputs: readonly Output[], fileName: string): Output[] =>
  outputs.filter((output) => {
    if (output === "copy") {
      return !!navigator.clipboard?.write && typeof ClipboardItem !== "undefined";
    }
    if (output === "share") {
      return !!navigator.canShare?.({ files: [pngFile(["png"], fileName)] });
    }
    return true;
  });

const DOWNLOAD_ICON = () => createSvgIcon("M12 4v11M7 11l5 5 5-5M5 20h14");
const COPY_ICON = () => createSvgIcon("M8 8h12v12H8zM16 8V4H4v12h4");
const SHARE_ICON = () => createSvgIcon("M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1");
// A picture (pixels), and a curve with its two end points (shapes)
const PNG_ICON = () => createSvgIcon("M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4");
const SVG_ICON = () => createSvgIcon("M6 17C6 10 10 6 17 6M4 17h4v4H4zM17 4h4v4h-4z");
const WITH_HINT = /^(.+?)(\s*[(（])([^()（）]+)([)）])$/;
const MENU_ICONS = { copy: COPY_ICON, share: SHARE_ICON, png: PNG_ICON, svg: SVG_ICON };

let menus = 0;

/**
 * Adds to the container what downloads the drawing: as an SVG file (coordinates rounded to 2
 * digits), once a panel has asked how it is to be, or as a PNG file (twice the pixels of the drawing; with `backgroundImage`, the
 * background, white, the picture and the lines at one pixel per drawing unit), and what copies or
 * shares that PNG. With two outputs or more it is one button that
 * opens a menu of them; with one it is a button that does it at once. It is disabled
 * while there is no shape, while a file is being made, and while the editor is disabled.
 */
export function mountExport(container: HTMLElement, editor: Editor, options: ExportOptions): Part {
  const { fileName, outputs, onExport = download, say, backgroundImage, animate } = options;
  const { drawing, labels } = editor;
  const names: Readonly<Record<Output, string>> = {
    copy: labels.copyImage,
    share: labels.share,
    png: labels.downloadPng,
    svg: labels.downloadSvg,
  };
  let busy = false;
  let sync = () => {};
  const disabled = () => busy || drawing.shapes.length === 0;

  let prepared: Promise<Blob> | undefined;
  let ready: Blob | undefined;
  const png = () => prepared ?? drawingPng(drawing, backgroundImage);
  const forget = () => {
    prepared = undefined;
    ready = undefined;
  };
  const prepare = () => {
    forget();
    const making = drawingPng(drawing, backgroundImage);
    prepared = making;
    making.then((blob) => {
      if (prepared === making) ready = blob;
    }, forget);
  };

  // `write` is called in the press itself: Safari refuses it after an `await`
  const copy = async () => {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png() })]);
    say?.(labels.copied);
  };
  const share = async (blob: Blob) => {
    try {
      await navigator.share({ files: [pngFile([blob], fileName)] });
    } catch (error) {
      const wasClosedByTheUser = error instanceof DOMException && error.name === "AbortError";
      if (!wasClosedByTheUser) throw error;
    }
  };
  const save = async (format: "svg" | "png") => {
    const blob =
      format === "svg" ? new Blob([settings.svg()], { type: "image/svg+xml" }) : await png();
    await onExport({ format, blob, fileName: `${fileName}.${format}` });
  };
  const failures: Partial<Record<Output, string>> = {
    copy: labels.copyFailed,
    share: labels.shareFailed,
  };
  const run = async (output: Output) => {
    if (busy) return;
    busy = true;
    sync();
    try {
      if (output === "copy") await copy();
      else if (output === "share") await share(ready ?? (await png()));
      else await save(output);
    } catch (error) {
      console.error(error);
      say?.(failures[output] ?? labels.saveFileFailed);
    } finally {
      forget();
      busy = false;
      sync();
    }
  };

  const settings = createSvgSettings(drawing, labels, animate, () => {
    hidePopup(settings.element);
    trigger.focus();
    void run("svg");
  });
  let trigger: HTMLButtonElement;
  /** The panel that asks how the SVG is to be, beside the button */
  const addSettings = (after: HTMLElement, opensOnPress: boolean) => {
    after.after(settings.element);
    return bindPopup(trigger, settings.element, `p2d-export-${++menus}`, settings.open, {
      opensOnPress,
      onClose: settings.close,
    });
  };
  const syncSettings = () => {
    settings.disable(editor.disabled || disabled());
    if (isPopupOpen(settings.element)) settings.refresh();
  };

  const [only] = outputs;
  if (only && outputs.length === 1) {
    const faces: Readonly<Record<Output, Pick<ButtonSpec, "icon" | "caption" | "text">>> = {
      copy: { icon: COPY_ICON, caption: names.copy },
      share: { icon: SHARE_ICON, caption: names.share },
      png: { text: "PNG" },
      svg: { text: "SVG" },
    };
    const part = mountButtons(container, editor, {
      kind: "export",
      legend: labels.download,
      buttons: [
        {
          name: names[only],
          ...faces[only],
          disabled,
          click: () => (only === "svg" ? undefined : run(only)),
        },
      ],
    });
    sync = part.sync;
    if (only !== "svg") return part;
    trigger = part.element.querySelector("button") as HTMLButtonElement;
    trigger.setAttribute("aria-haspopup", "dialog");
    addSettings(trigger, true);
    const stop = editor.watch(syncSettings);
    return {
      element: part.element,
      destroy() {
        stop();
        settings.close();
        part.destroy();
      },
    };
  }

  const part = mountButtons(container, editor, {
    kind: "export",
    legend: labels.download,
    buttons: [
      {
        name: labels.download,
        icon: DOWNLOAD_ICON,
        caption: labels.downloadCaption,
        disabled,
        click() {},
      },
    ],
  });
  trigger = part.element.querySelector("button") as HTMLButtonElement;
  trigger.setAttribute("aria-haspopup", "menu");

  const menu = el("div", "p2d-menu p2d-export-menu");
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", labels.download);
  for (const output of outputs) {
    const item = el("button");
    const icon = el("span", "p2d-icon");
    setIcon(icon, MENU_ICONS[output]);
    // A name that ends with an explanation in brackets, as "Save as SVG (sharp at any size)":
    // the explanation goes on a quiet second line. The brackets stay in the text, out of sight, so
    // that the name reads as it is written.
    const [, name, open, hint, close] = WITH_HINT.exec(names[output]) ?? [];
    if (name && open && hint && close) {
      const words = el("span", "p2d-menu-words");
      const second = el("span", "p2d-menu-hint");
      second.append(
        el("span", "p2d-visually-hidden", open),
        hint,
        el("span", "p2d-visually-hidden", close),
      );
      words.append(el("span", "", name), second);
      item.append(icon, words);
    } else {
      item.append(icon, names[output]);
    }
    item.type = "button";
    item.value = output;
    item.tabIndex = -1;
    item.setAttribute("role", "menuitem");
    menu.append(item);
  }
  trigger.after(menu);

  const enter = () => menu.querySelector("button")?.focus();
  bindPopup(trigger, menu, `p2d-export-${++menus}`, () => {
    enter();
    if (outputs.includes("share")) prepare();
  });
  bindMenuKeys(trigger, menu, enter);
  bindMenuLetters(menu);
  const settingsPopup = outputs.includes("svg") ? addSettings(menu, false) : undefined;
  menu.addEventListener("click", (event) => {
    const item = event.target instanceof Element ? event.target.closest("button") : null;
    const output = outputs.find((each) => each === item?.value);
    if (!output) return;
    hidePopup(menu);
    trigger.focus();
    if (output === "svg") settingsPopup?.open();
    else void run(output);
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
  const stop = editor.watch(() => {
    forget();
    syncItems();
    if (settingsPopup) syncSettings();
  });
  return {
    element: part.element,
    destroy() {
      stop();
      settings.close();
      part.destroy();
    },
  };
}
