import {
  newShapeId,
  type Patch,
  type PathShape,
  type Shape,
  type ShapeText,
  topZ,
} from "../core/index.ts";
import { IDENTITY, isIdentity, type Matrix, multiply, scaleOf } from "../core/matrix.ts";
import { lineHeightOf } from "../core/text.ts";
import { shapeIn } from "./frame.ts";
import { touchableFor } from "./hit.ts";
import { textBox, textSize } from "./text-box.ts";
import { type SizeControl, type TextSizing, textSizings } from "./text-sizing.ts";
import type { ToolEnvBetweenPresses } from "./tool.ts";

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
  sizing?: TextSizing | undefined;
  ended?(): void;
}

export interface CaretFollower {
  /** Called in place of `placeField`, and once more when the field is removed from the page */
  place(): void;
  /** Called when the size of the text changed: shows the caret wherever it is now */
  show(): void;
}

/** Keeps the caret of a field in sight. It reads `options.text` again each time: its size may change */
export type FollowCaret = (
  env: ToolEnvBetweenPresses,
  options: Readonly<TextFieldOptions>,
  field: HTMLTextAreaElement,
  placeField: () => void,
) => CaretFollower;

let followCaret: FollowCaret | undefined;

/** `editTool` does not import what follows the caret, so that a page with it and without `textTool` stays small */
export const followCaretsWith = (follow: FollowCaret): void => {
  followCaret = follow;
};

const isEmpty = (value: string): boolean => value.trim() === "";

export function textFieldLabel(owner: string, label: unknown, option = "label"): string {
  if (label === undefined) return "Text";
  if (typeof label !== "string") throw new TypeError(`${owner}: ${option} must be a string`);
  return label;
}

export const openWordsOf = (
  env: ToolEnvBetweenPresses,
  shape: Shape,
  label: string,
  ended: () => void,
): TextField | null =>
  shape.type === "path" && shape.text
    ? openTextField(env, {
        text: shape.text,
        fill: shape.style.fillStyle ?? "#000",
        at: shape.transform ?? IDENTITY,
        label,
        shape,
        sizing: env.canvas && textSizings.get(env.canvas),
        ended,
      })
    : null;

export function openTextField(
  env: ToolEnvBetweenPresses,
  given: TextFieldOptions,
): TextField | null {
  const { canvas, toClient } = env;
  if (!canvas || !toClient) return null;
  const options = { ...given };
  const { fill, at, shape, sizing } = options;
  const { value: valueBefore, size: sizeBefore, family } = options.text;
  const shownScale = scaleOf(at);
  const before = document.activeElement;
  const field = document.createElement("textarea");
  field.value = valueBefore;
  field.setAttribute("aria-label", options.label);
  field.setAttribute("wrap", "off");
  field.style.cssText =
    "position:absolute;left:0;top:0;margin:0;padding:0;border:0;box-sizing:content-box;" +
    "background:transparent;resize:none;overflow:hidden;white-space:pre;" +
    "min-width:0;min-height:0;max-width:none;max-height:none;transform-origin:0 0";
  field.style.color = fill;
  let composing = false;
  let open = true;
  let control: SizeControl | undefined;

  const placeField = (): void => {
    if (!open) return;
    const MIN_FONT_PX = 16;
    const { size } = options.text;
    const [a, b, c, d, e, f] = multiply(toClient(), at);
    const scale = scaleOf([a, b, c, d, 0, 0]);
    const { width, height } = textSize({ value: field.value, size, family });
    // Safari on iPhone zooms the page into a field whose font is under 16px
    const font = Math.max(MIN_FONT_PX, size * scale);
    const pxPerUnit = font / size;
    field.style.font = `${font}px ${family}`;
    field.style.lineHeight = `${lineHeightOf(size) * pxPerUnit}px`;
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
    control?.place();
  };

  const { place, show } = followCaret?.(env, options, field, placeField) ?? {
    place: placeField,
    show: placeField,
  };

  const write = (): void => {
    const { store } = env;
    const value = field.value;
    const { size } = options.text;
    const resized = size !== sizeBefore;
    let patch: Patch | null = null;
    if (shape) {
      // Typing takes long: what others changed meanwhile (place, color, size) stays, and the
      // words are written unless they removed, hid or locked the text
      const now = shapeIn(store.getScene(), shape.id);
      if (now?.type !== "path" || !now.text || !touchableFor(env, now)) return;
      if (isEmpty(value)) patch = { op: "delete", id: now.id };
      else if (value !== now.text.value || (resized && size !== now.text.size)) {
        const next = { ...now.text, value, ...(resized && { size }) };
        patch = { op: "update", id: now.id, props: { text: next, d: textBox(next) } };
      }
    } else if (!isEmpty(value)) {
      const next = { ...options.text, value };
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
    if (!patch) return;
    store.apply(patch);
    if (sizing && patch.op !== "delete" && (resized || !shape)) sizing.size = size * shownScale;
  };

  const end = (): boolean => {
    if (!open) return false;
    open = false;
    forget();
    removeEventListener("scroll", place, true);
    const { activeElement } = document;
    const hadFocus = activeElement === field || !!control?.has(activeElement);
    control?.remove();
    field.remove();
    place();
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
  const forget = env.onToolEnd?.(end) ?? (() => {});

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
  field.addEventListener("blur", ({ relatedTarget }) => {
    if (!control?.has(relatedTarget)) end();
  });
  addEventListener("scroll", place, { capture: true, passive: true });
  if (shape) env.holdDraft?.([{ op: "delete", id: shape.id }]);
  canvas.after(field);
  control = sizing?.open({
    element: field,
    get size() {
      return options.text.size * shownScale;
    },
    resize(shown) {
      options.text = { ...options.text, size: Number((shown / shownScale).toPrecision(12)) };
      show();
    },
    end,
  });
  place();
  field.focus({ preventScroll: true });
  field.setSelectionRange(field.value.length, field.value.length);
  return { place, end };
}
