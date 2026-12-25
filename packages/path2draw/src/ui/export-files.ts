import type { DrawingAppOptions, ExportedFile } from "../publicInterface.ts";
import type { Editor } from "./editor.ts";
import { el } from "./el.ts";
import { type ExportButton, type Output, pngFile } from "./export.ts";
import { drawingPng } from "./picture.ts";
import { drawingSvg } from "./playback.ts";
import { bindMenuKeys, bindPopup, hidePopup } from "./popup.ts";

/**
 * The options of {@link connectExport}.
 */
export interface ExportOptions {
  fileName: string;
  outputs: readonly Output[];
  onExport?: ((file: ExportedFile) => void | Promise<void>) | undefined;
  animate?: DrawingAppOptions["animate"];
  say(message: string): void;
  /** The picture under the lines: the PNG is the background, white, the picture and the lines, one pixel per drawing unit. */
  backgroundImage?: CanvasImageSource | undefined;
}

function download({ blob, fileName }: ExportedFile): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

let menus = 0;

/**
 * Gives the button of the export what it does: it downloads the drawing as an SVG file (coordinates
 * rounded to 2 digits) or as a PNG file (twice the pixels of the drawing; with `backgroundImage`,
 * the background, white, the picture and the lines at one pixel per drawing unit), and copies or
 * shares that PNG. With two outputs or more the button opens a menu of them. Returns a function
 * that stops following the editor.
 */
export function connectExport(
  button: ExportButton,
  editor: Editor,
  options: ExportOptions,
): () => void {
  const { fileName, outputs, onExport = download, say, backgroundImage, animate } = options;
  const { drawing, labels } = editor;
  const { trigger } = button;
  let sync = button.sync;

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
    say(labels.copied);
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
      format === "svg"
        ? new Blob([drawingSvg(drawing, animate)], { type: "image/svg+xml" })
        : await png();
    await onExport({ format, blob, fileName: `${fileName}.${format}` });
  };
  const failures: Partial<Record<Output, string>> = {
    copy: labels.copyFailed,
    share: labels.shareFailed,
  };
  const run = async (output: Output) => {
    if (button.busy) return;
    button.busy = true;
    sync();
    try {
      if (output === "copy") await copy();
      else if (output === "share") await share(ready ?? (await png()));
      else await save(output);
    } catch (error) {
      console.error(error);
      say(failures[output] ?? labels.saveFileFailed);
    } finally {
      forget();
      button.busy = false;
      sync();
    }
  };

  const [only] = outputs;
  if (only && outputs.length === 1) {
    trigger.addEventListener("click", () => run(only));
    return () => {};
  }

  const names: Readonly<Record<Output, string>> = {
    copy: labels.copyImage,
    share: labels.share,
    png: labels.downloadPng,
    svg: labels.downloadSvg,
  };
  const menu = el("div", "p2d-menu p2d-export-menu");
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", labels.download);
  for (const output of outputs) {
    const item = el("button", undefined, names[output]);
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
  menu.addEventListener("click", (event) => {
    const item = event.target instanceof Element ? event.target.closest("button") : null;
    const output = outputs.find((each) => each === item?.value);
    if (!output) return;
    hidePopup(menu);
    trigger.focus();
    void run(output);
  });

  const syncItems = () => {
    for (const item of menu.querySelectorAll("button")) {
      item.disabled = editor.disabled || button.isDisabled();
    }
  };
  sync = () => {
    button.sync();
    syncItems();
  };
  return editor.watch(() => {
    forget();
    syncItems();
  });
}
