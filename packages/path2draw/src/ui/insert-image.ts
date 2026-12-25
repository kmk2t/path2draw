import { mountButtons } from "./buttons.ts";
import { el } from "./el.ts";
import { takesText } from "./shortcuts.ts";
import type { StartedEditor } from "./started-editor.ts";
import { createSvgIcon } from "./svg.ts";
import type { Part } from "./toolbar.ts";

const ICON = () => createSvgIcon("M4 5h16v14H4ZM4 16l5-5 4 4 3-3 4 4M9 9h.01");

const isPicture = (file: File): boolean => file.type.startsWith("image/");

function picturesOf(transfer: DataTransfer | null): File[] {
  if (!transfer) return [];
  const files = [...transfer.files];
  if (files.length === 0) {
    for (const item of transfer.items) {
      const file = item.kind === "file" ? item.getAsFile() : null;
      if (file) files.push(file);
    }
  }
  return files.filter(isPicture);
}

/** Puts pictures into the drawing until the signal, and says so when there is none or one cannot be read */
export type InsertImages = (pictures: readonly File[], signal: AbortSignal) => void;

export function mountInsertImage(
  container: HTMLElement,
  editor: StartedEditor,
  insert: InsertImages,
): Part {
  const { labels } = editor;
  const inputEvents = new AbortController();
  const input = el("input");
  input.type = "file";
  input.accept = "image/*";
  input.hidden = true;
  const part = mountButtons(container, editor, {
    kind: "insert",
    legend: labels.insertImage,
    buttons: [
      {
        name: labels.insertImage,
        icon: ICON,
        caption: labels.insertImageCaption,
        disabled: () => false,
        click: () => input.click(),
      },
    ],
  });
  input.addEventListener(
    "change",
    () => {
      const files = [...(input.files ?? [])];
      input.value = "";
      if (files.length > 0) insert(files, inputEvents.signal);
    },
    { signal: inputEvents.signal },
  );
  part.element.append(input);
  const sync = () => {
    input.disabled = editor.disabled;
  };
  const stop = editor.watch(sync);
  sync();
  return {
    element: part.element,
    destroy() {
      inputEvents.abort();
      stop();
      part.destroy();
    },
  };
}

export function bindImageInput(
  pasteTarget: EventTarget,
  dropTarget: HTMLElement,
  insert: InsertImages,
  takesNone: () => boolean = () => false,
): () => void {
  const imageEvents = new AbortController();
  const onPaste = (event: Event) => {
    if (!(event instanceof ClipboardEvent) || takesText(event.composedPath()[0])) return;
    if (takesNone()) return;
    const files = picturesOf(event.clipboardData);
    if (files.length === 0) return;
    event.preventDefault();
    insert(files, imageEvents.signal);
  };
  const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;
  const onDragOver = (event: Event) => {
    if (!(event instanceof DragEvent) || !hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = takesNone() ? "none" : "copy";
  };
  const onDrop = (event: Event) => {
    if (!(event instanceof DragEvent) || !hasFiles(event)) return;
    event.preventDefault();
    if (takesNone()) return;
    insert(picturesOf(event.dataTransfer), imageEvents.signal);
  };
  const options = { signal: imageEvents.signal };
  pasteTarget.addEventListener("paste", onPaste, options);
  dropTarget.addEventListener("dragover", onDragOver, options);
  dropTarget.addEventListener("drop", onDrop, options);
  return () => imageEvents.abort();
}
