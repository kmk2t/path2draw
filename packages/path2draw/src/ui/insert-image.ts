import { imageShape } from "../index.ts";
import { mountButtons } from "./buttons.ts";
import { el } from "./color-control.ts";
import type { Editor } from "./editor.ts";
import { takesText } from "./shortcuts.ts";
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

async function insert(
  editor: Editor,
  file: Blob,
  failed: () => void,
  signal: AbortSignal,
): Promise<void> {
  const { drawing } = editor;
  if (editor.disabled || signal.aborted) return;
  try {
    const draft = await imageShape(file, drawing);
    while (drawing.active && !editor.disabled && !signal.aborted) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    if (signal.aborted) return;
    if (editor.disabled) {
      failed();
      return;
    }
    const selecting = editor.tools.find((tool) => tool.id === editor.tool)?.selects;
    if (!selecting) {
      const first = editor.tools.find((tool) => tool.selects);
      if (first) editor.setTool(first.id);
    }
    const [id] = drawing.update([draft]);
    if (id) drawing.select([id]);
  } catch {
    if (!signal.aborted) failed();
  }
}

export function mountInsertImage(container: HTMLElement, editor: Editor, failed: () => void): Part {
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
    async () => {
      const files = [...(input.files ?? [])];
      input.value = "";
      for (const file of files) await insert(editor, file, failed, inputEvents.signal);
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
  editor: Editor,
  pasteTarget: EventTarget,
  dropTarget: HTMLElement,
  failed: () => void,
  takesNone: () => boolean = () => false,
): () => void {
  const imageEvents = new AbortController();
  const take = async (files: readonly File[]) => {
    for (const file of files) await insert(editor, file, failed, imageEvents.signal);
  };
  const onPaste = (event: Event) => {
    if (!(event instanceof ClipboardEvent) || takesText(event.composedPath()[0])) return;
    if (takesNone()) return;
    const files = picturesOf(event.clipboardData);
    if (files.length === 0) return;
    event.preventDefault();
    void take(files);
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
    const pictures = picturesOf(event.dataTransfer);
    if (pictures.length === 0) failed();
    else void take(pictures);
  };
  const options = { signal: imageEvents.signal };
  pasteTarget.addEventListener("paste", onPaste, options);
  dropTarget.addEventListener("dragover", onDragOver, options);
  dropTarget.addEventListener("drop", onDrop, options);
  return () => imageEvents.abort();
}
