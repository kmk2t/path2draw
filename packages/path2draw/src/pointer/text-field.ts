import { newShapeId, type Patch, type PathShape, type ShapeText, topZ } from "../core/index.ts";
import { isIdentity, type Matrix, multiply, scaleOf } from "../core/matrix.ts";
import { lineHeightOf, textLines } from "../core/text.ts";
import { asPressed } from "./frame.ts";
import type { ToolEnv } from "./tool.ts";

export interface TextField {
  place(): void;
  end(): boolean;
}

export interface TextFieldOptions {
  text: ShapeText;
  fill: string;
  at: Matrix;
  label: string;
  shape?: PathShape;
  ended?(): void;
}

let measuring: CanvasRenderingContext2D | null = null;

function textSize({ value, size, family }: ShapeText): { width: number; height: number } {
  const ROUNDING_SLACK = 1e-6;
  measuring ??= document.createElement("canvas").getContext("2d");
  const lines = textLines(value);
  let width = 0;
  if (measuring) {
    measuring.font = `${size}px ${family}`;
    for (const line of lines) width = Math.max(width, measuring.measureText(line).width);
  }
  const up = (n: number): number => Math.ceil(n * 100 - ROUNDING_SLACK) / 100;
  return { width: up(width), height: up(lines.length * lineHeightOf(size)) };
}

export function textBox(text: ShapeText): string {
  const { width, height } = textSize(text);
  return `M0 0H${width}V${height}H0Z`;
}

const MIN_FONT_PX = 16;
const isEmpty = (value: string): boolean => value.trim() === "";

export function textFieldLabel(owner: string, label: unknown, option = "label"): string {
  if (label === undefined) return "Text";
  if (typeof label !== "string") throw new TypeError(`${owner}: ${option} must be a string`);
  return label;
}

export function openTextField(env: ToolEnv, options: TextFieldOptions): TextField | null {
  const { canvas, toClient } = env;
  if (!canvas || !toClient) return null;
  const { text, fill, at, shape } = options;
  const { size, family } = text;
  const before = document.activeElement;
  const field = document.createElement("textarea");
  field.value = text.value;
  field.setAttribute("aria-label", options.label);
  field.setAttribute("wrap", "off");
  field.style.cssText =
    "position:absolute;left:0;top:0;margin:0;padding:0;border:0;box-sizing:content-box;" +
    "background:transparent;resize:none;overflow:hidden;white-space:pre;" +
    "min-width:0;min-height:0;max-width:none;max-height:none;transform-origin:0 0;line-height:1.2";
  field.style.color = fill;
  let composing = false;
  let open = true;

  const place = (): void => {
    if (!open) return;
    const [a, b, c, d, e, f] = multiply(toClient(), at);
    const scale = scaleOf([a, b, c, d, 0, 0]);
    const { width, height } = textSize({ value: field.value, size, family });
    // Safari on iPhone zooms the page into a field whose font is under 16px
    const font = Math.max(MIN_FONT_PX, size * scale);
    const pxPerUnit = font / size;
    field.style.font = `${font}px ${family}`;
    field.style.width = `${(width + size) * pxPerUnit}px`;
    field.style.height = `${height * pxPerUnit}px`;
    field.style.transform = "none";
    const origin = field.getBoundingClientRect();
    const [ta, tb, tc, td] = [a, b, c, d].map((n) => n / pxPerUnit) as [
      number,
      number,
      number,
      number,
    ];
    field.style.transform = `matrix(${ta},${tb},${tc},${td},${e - origin.left},${f - origin.top})`;
  };

  const write = (): void => {
    const { store } = env;
    const value = field.value;
    let patch: Patch | null = null;
    if (shape) {
      if (!asPressed(env, shape)) return;
      if (isEmpty(value)) patch = { op: "delete", id: shape.id };
      else if (value !== shape.text?.value) {
        const next = { ...text, value };
        patch = { op: "update", id: shape.id, props: { text: next, d: textBox(next) } };
      }
    } else if (!isEmpty(value)) {
      const next = { ...text, value };
      patch = {
        op: "put",
        shape: {
          type: "path",
          id: newShapeId(),
          z: topZ(store.getScene()),
          d: textBox(next),
          style: { fillStyle: fill },
          text: next,
          ...(!isIdentity(at) && { transform: at }),
        },
      };
    }
    if (patch) store.apply(patch);
  };

  const end = (): boolean => {
    if (!open) return false;
    open = false;
    forget();
    removeEventListener("scroll", place, true);
    const hadFocus = document.activeElement === field;
    field.remove();
    env.holdDraft?.([]);
    try {
      write();
    } finally {
      if (hadFocus && before instanceof HTMLElement && before !== document.body) {
        before.focus({ preventScroll: true });
      }
      options.ended?.();
    }
    return true;
  };

  field.addEventListener("input", place);
  field.addEventListener("compositionstart", () => {
    composing = true;
  });
  field.addEventListener("compositionend", () => {
    composing = false;
  });
  field.addEventListener("keydown", (event) => {
    const IME_PROCESSING_KEY = 229;
    if (composing || event.isComposing || event.keyCode === IME_PROCESSING_KEY) return;
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    end();
  });
  field.addEventListener("blur", () => {
    end();
  });
  const forget = env.onToolEnd?.(end) ?? (() => {});
  addEventListener("scroll", place, { capture: true, passive: true });
  if (shape) env.holdDraft?.([{ op: "delete", id: shape.id }]);
  canvas.after(field);
  place();
  field.focus({ preventScroll: true });
  field.setSelectionRange(field.value.length, field.value.length);
  return { place, end };
}
