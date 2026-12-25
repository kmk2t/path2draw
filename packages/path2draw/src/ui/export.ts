import { type ButtonSpec, mountButtons } from "./buttons.ts";
import type { StartedEditor } from "./started-editor.ts";
import { createSvgIcon } from "./svg.ts";
import type { Part } from "./toolbar.ts";

export type Output = "copy" | "share" | "png" | "svg";

export const OUTPUTS: readonly Output[] = ["copy", "share", "png", "svg"];

export const pngFile = (parts: BlobPart[], fileName: string): File =>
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

export interface ExportButton extends Part {
  readonly trigger: HTMLButtonElement;
  /** True while a file is being made */
  busy: boolean;
  isDisabled(): boolean;
  sync(): void;
}

/**
 * Adds to the container the button of the export: with two outputs or more it opens a menu of them,
 * with one it does it at once. It is disabled while there is no shape, while a file is being made,
 * and while the editor is disabled. `connectExport` (`export-files.ts`) gives it what it does.
 */
export function mountExportButton(
  container: HTMLElement,
  editor: StartedEditor,
  outputs: readonly Output[],
): ExportButton {
  const { drawing, labels } = editor;
  const [only] = outputs;
  const faces: Readonly<Record<Output, Pick<ButtonSpec, "name" | "icon" | "caption" | "text">>> = {
    copy: { name: labels.copyImage, icon: COPY_ICON, caption: labels.copyImage },
    share: { name: labels.share, icon: SHARE_ICON, caption: labels.share },
    png: { name: labels.downloadPng, text: "PNG" },
    svg: { name: labels.downloadSvg, text: "SVG" },
  };
  const menu = { name: labels.download, icon: DOWNLOAD_ICON, caption: labels.downloadCaption };
  const isDisabled = () => button.busy || drawing.shapes.length === 0;
  const button = { busy: false, isDisabled };
  const part = mountButtons(container, editor, {
    kind: "export",
    legend: labels.download,
    buttons: [
      {
        ...(only && outputs.length === 1 ? faces[only] : menu),
        disabled: isDisabled,
        click() {},
      },
    ],
  });
  const trigger = part.element.querySelector("button") as HTMLButtonElement;
  if (outputs.length > 1) trigger.setAttribute("aria-haspopup", "menu");
  return Object.assign(button, part, { trigger });
}
