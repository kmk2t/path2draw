import { type SizableField, textSizings } from "../pointer/internals.ts";
import type { Labels } from "../publicInterface.ts";
import { placeBesideField } from "./bar-place.ts";
import { BESIDE_A_BAR_CSS_PX, type Edges } from "./clear-room.ts";
import { el } from "./color-control.ts";
import { createSvgIcon } from "./svg.ts";

const SMALLEST = 1;
const LARGEST = 10_000;
const REPEATS_AFTER_MS = 400;
const REPEATS_EVERY_MS = 120;

export type Direction = -1 | 1;

/** The next round size in the direction, about a fifth larger or smaller, or the same size at the limit. */
export function nextSize(size: number, direction: Direction): number {
  const OF_EACH_POWER_OF_TEN = [1, 1.2, 1.4, 1.6, 2, 2.4, 2.8, 3.2, 4, 4.8, 5.6, 6.4, 8];
  const TOO_CLOSE_TO_SEE = 1.05;
  if (direction > 0 ? size >= LARGEST : size <= SMALLEST) return size;
  const power = 10 ** Math.floor(Math.log10(size));
  const sizes = [power / 10, power, power * 10].flatMap((tens) =>
    OF_EACH_POWER_OF_TEN.map((n) => Number((n * tens).toPrecision(3))),
  );
  const next =
    direction > 0
      ? sizes.find((n) => n >= size * TOO_CLOSE_TO_SEE)
      : sizes.findLast((n) => n <= size / TOO_CLOSE_TO_SEE);
  return Math.min(LARGEST, Math.max(SMALLEST, next ?? size));
}

export const sizeInWords = (size: number): string =>
  String(size < 10 ? Math.round(size * 10) / 10 : Math.round(size));

export interface SizeTarget {
  /** The sizes of the texts, as they are shown */
  sizes(): readonly number[];
  step(direction: Direction): void;
  /** Called once after the steps of one press */
  settle?(): void;
}

export interface SizeStepper {
  readonly element: HTMLElement;
  sync(): void;
  /** Ends a press that is still held */
  release(): void;
}

export function createSizeStepper(labels: Labels, target: SizeTarget): SizeStepper {
  const element = el("div", "p2d-size-steps");
  const value = el("output", "p2d-size-value");
  let timer: ReturnType<typeof setTimeout> | undefined;
  let held: AbortController | undefined;

  const canStep = (direction: Direction) =>
    target.sizes().some((size) => nextSize(size, direction) !== size);
  const step = (direction: Direction) => {
    if (canStep(direction)) target.step(direction);
    sync();
  };
  const release = () => {
    if (!held) return;
    held.abort();
    held = undefined;
    clearTimeout(timer);
    target.settle?.();
  };
  const hold = (direction: Direction) => {
    release();
    held = new AbortController();
    const { signal } = held;
    for (const type of ["pointerup", "pointercancel"]) {
      window.addEventListener(type, release, { signal });
    }
    const repeat = () => {
      step(direction);
      timer = setTimeout(repeat, REPEATS_EVERY_MS);
    };
    step(direction);
    timer = setTimeout(repeat, REPEATS_AFTER_MS);
  };

  const makeButton = (direction: Direction, name: string, icon: string) => {
    const button = el("button", "p2d-button");
    button.type = "button";
    button.title = name;
    button.setAttribute("aria-label", name);
    const box = el("span", "p2d-icon");
    box.append(createSvgIcon(icon));
    button.append(box);
    const keepTheFocusWhereItIs = (event: Event) => event.preventDefault();
    button.addEventListener("mousedown", keepTheFocusWhereItIs);
    button.addEventListener("contextmenu", keepTheFocusWhereItIs);
    let stepped = false;
    button.addEventListener("pointerdown", (event) => {
      keepTheFocusWhereItIs(event);
      if (!event.isPrimary || event.button !== 0) return;
      stepped = true;
      hold(direction);
    });
    button.addEventListener("pointerleave", release);
    button.addEventListener("click", (event) => {
      const fromTheKeyboard = event.detail === 0;
      if (fromTheKeyboard || !stepped) {
        step(direction);
        target.settle?.();
      }
      stepped = false;
    });
    return button;
  };
  const smaller = makeButton(-1, labels.smallerText, "M4 18 8.5 7 13 18M5.6 14.2h5.8M16 12h5");
  const larger = makeButton(1, labels.largerText, "M2.5 19 8.5 4l6 15M4.7 14h7.6M16 12h6M19 9v6");

  const sync = () => {
    const words = [...new Set(target.sizes().map(sizeInWords))];
    const text = words.length > 1 ? labels.mixed : (words[0] ?? "");
    if (value.value !== text) value.value = text;
    // Not `disabled`: a button that is disabled loses the focus, and the text field ends with it
    smaller.setAttribute("aria-disabled", String(!canStep(-1)));
    larger.setAttribute("aria-disabled", String(!canStep(1)));
  };
  element.append(smaller, value, larger);
  return { element, sync, release };
}

/**
 * Puts the steps of the size beside each text field that opens over the canvas, and lets the
 * texts start in the size that was used last. Returns a function that stops it.
 */
export function sizeTextsWhileTyping(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  labels: Labels,
  uncoveredCanvas: () => Edges,
): () => void {
  const seenRoom = (height: number): Edges => {
    const at = stage.getBoundingClientRect();
    const seen = window.visualViewport;
    const left = (seen?.offsetLeft ?? 0) - at.left;
    const top = (seen?.offsetTop ?? 0) - at.top;
    const within = (room: Edges): Edges => ({
      left: Math.max(room.left, left) + BESIDE_A_BAR_CSS_PX,
      top: Math.max(room.top, top) + BESIDE_A_BAR_CSS_PX,
      right: Math.min(room.right, left + (seen?.width ?? innerWidth)) - BESIDE_A_BAR_CSS_PX,
      bottom: Math.min(room.bottom, top + (seen?.height ?? innerHeight)) - BESIDE_A_BAR_CSS_PX,
    });
    const clear = within(uncoveredCanvas());
    return clear.bottom - clear.top >= height
      ? clear
      : within({ left: 0, top: 0, right: at.width, bottom: at.height });
  };

  const open = (field: SizableField) => {
    const { element, sync, release } = createSizeStepper(labels, {
      sizes: () => [field.size],
      step: (direction) => field.resize(nextSize(field.size, direction)),
    });
    element.classList.add("p2d-root", "p2d-typing-size");
    element.setAttribute("role", "group");
    element.setAttribute("aria-label", labels.textSize);
    const has = (target: EventTarget | null) =>
      target === field.element || (target instanceof Node && element.contains(target));
    element.addEventListener("focusout", ({ relatedTarget }) => {
      if (!has(relatedTarget)) field.end();
    });
    element.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      field.end();
    });
    sync();
    field.element.after(element);
    return {
      has,
      place() {
        const from = stage.getBoundingClientRect();
        const at = field.element.getBoundingClientRect();
        const bar = { width: element.offsetWidth, height: element.offsetHeight };
        const place = placeBesideField(
          { left: at.left - from.left, top: at.top - from.top },
          bar,
          seenRoom(bar.height),
        );
        element.style.left = `${Math.round(place.left)}px`;
        element.style.top = `${Math.round(place.top)}px`;
      },
      remove() {
        release();
        element.remove();
      },
    };
  };
  textSizings.set(canvas, { open });
  return () => {
    textSizings.delete(canvas);
  };
}
