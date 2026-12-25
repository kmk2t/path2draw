import { imageShape } from "../index.ts";
import type { Editor } from "./editor.ts";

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

/** Puts the pictures into the drawing, one after the other. No picture is a failure too. */
export async function insertImages(
  editor: Editor,
  pictures: readonly File[],
  failed: () => void,
  signal: AbortSignal,
): Promise<void> {
  if (pictures.length === 0) failed();
  for (const picture of pictures) await insert(editor, picture, failed, signal);
}
