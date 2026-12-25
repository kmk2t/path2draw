import type { ShapeData } from "../index.ts";
import type { StartedEditor } from "./started-editor.ts";

export function setSwatch(el: HTMLElement, prop: string, value: string | undefined): void {
  el.style.setProperty(prop, value ?? "transparent");
  if (value === undefined) el.dataset.empty = "true";
  else delete el.dataset.empty;
}

export const coloredShape = ({ drawing }: StartedEditor): ShapeData | undefined =>
  drawing.selection.shapes.find((shape) => !shape.image);

export function shownStyle(editor: StartedEditor): {
  color?: string;
  fill?: string;
  width?: number;
} {
  const { drawing, color, fill, width } = editor;
  const selected = coloredShape(editor) ?? drawing.selection.shapes[0];
  if (selected?.text) return { color: selected.style.fillStyle, fill: selected.style.fillStyle };
  const style = selected
    ? selected.style
    : { strokeStyle: color, fillStyle: fill ?? undefined, lineWidth: width };
  return { color: style?.strokeStyle, fill: style?.fillStyle, width: style?.lineWidth };
}
