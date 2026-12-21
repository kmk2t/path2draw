import { imageShape } from "../index.ts";
import { mountButtons } from "./buttons.ts";
import { el } from "./color-control.ts";
import type { Editor } from "./editor.ts";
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

async function insert(editor: Editor, file: Blob, failed: () => void): Promise<void> {
  const { drawing } = editor;
  if (editor.disabled) return;
  try {
    const draft = await imageShape(file, drawing);
    if (editor.disabled || drawing.active) return;
    const selecting = editor.tools.find((tool) => tool.id === editor.tool)?.selects;
    if (!selecting) {
      const first = editor.tools.find((tool) => tool.selects);
      if (first) editor.setTool(first.id);
    }
    const [id] = drawing.update([draft]);
    if (id) drawing.select([id]);
  } catch {
    failed();
  }
}

export function mountInsertImage(container: HTMLElement, editor: Editor, failed: () => void): Part {
  const { labels } = editor;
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
        disabled: () => false,
        click: () => input.click(),
      },
    ],
  });
  input.addEventListener("change", async () => {
    const files = [...(input.files ?? [])];
    input.value = "";
    for (const file of files) await insert(editor, file, failed);
  });
  part.element.append(input);
  const sync = () => {
    input.disabled = editor.disabled;
  };
  const stop = editor.watch(sync);
  sync();
  return {
    element: part.element,
    destroy() {
      stop();
      part.destroy();
    },
  };
}

const isEditable = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches("input, textarea, select"));

export function bindImageInput(
  editor: Editor,
  pasteTarget: EventTarget,
  dropTarget: HTMLElement,
  failed: () => void,
): () => void {
  const take = async (files: readonly File[]) => {
    for (const file of files) await insert(editor, file, failed);
  };
  const onPaste = (event: Event) => {
    if (!(event instanceof ClipboardEvent) || isEditable(event.target)) return;
    const files = picturesOf(event.clipboardData);
    if (files.length === 0) return;
    event.preventDefault();
    void take(files);
  };
  const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;
  const onDragOver = (event: Event) => {
    if (!(event instanceof DragEvent) || !hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  };
  const onDrop = (event: Event) => {
    if (!(event instanceof DragEvent) || !hasFiles(event)) return;
    event.preventDefault();
    void take(picturesOf(event.dataTransfer));
  };
  pasteTarget.addEventListener("paste", onPaste);
  dropTarget.addEventListener("dragover", onDragOver);
  dropTarget.addEventListener("drop", onDrop);
  return () => {
    pasteTarget.removeEventListener("paste", onPaste);
    dropTarget.removeEventListener("dragover", onDragOver);
    dropTarget.removeEventListener("drop", onDrop);
  };
}
