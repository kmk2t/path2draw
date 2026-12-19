import { type Editor, onSettled, stepHistory } from "./editor.ts";
import { activeElementOf } from "./popup.ts";
import type { Part } from "./toolbar.ts";

/** How long the notice after Clear stays, in milliseconds. */
export const CLEAR_NOTICE_MS = 6000;

export interface ClearNotice extends Part {
  /** Shows the notice for {@link CLEAR_NOTICE_MS}; a second call starts the time again. */
  show(): void;
}

/**
 * The notice under the paper after Clear: "Everything cleared" and an Undo button that brings the
 * shapes back (Clear is one undo step). It goes away 6 seconds after it was shown, or after the
 * focus or the pointer left it, and at once when the drawing changes (a stroke, Undo from the
 * button or the keys, Redo). When it goes away with the focus in it, the focus goes to the app, and
 * after its own Undo to the Undo button of the app.
 */
export function mountClearNotice(container: HTMLElement, editor: Editor): ClearNotice {
  const { drawing, labels } = editor;
  const element = document.createElement("div");
  element.className = "p2d-notice";
  element.setAttribute("aria-live", "polite");
  let timer: ReturnType<typeof setTimeout> | undefined;
  let shown: HTMLElement | undefined;
  const holds = new Set<"focus" | "pointer">();

  const app = () => element.closest<HTMLElement>(".p2d-app");
  const focusUndoOfTheApp = () => {
    const undo = [
      ...(app()?.querySelectorAll<HTMLButtonElement>(".p2d-history .p2d-button") ?? []),
    ].find((b) => b.getAttribute("aria-label") === labels.undo && !b.disabled);
    undo?.focus({ preventScroll: true });
  };
  const hide = () => {
    clearTimeout(timer);
    timer = undefined;
    const box = shown;
    shown = undefined;
    const hadFocus = box?.contains(activeElementOf(element)) ?? false;
    box?.remove();
    holds.clear();
    if (hadFocus) app()?.focus({ preventScroll: true });
  };
  const count = () => {
    clearTimeout(timer);
    timer = shown && holds.size === 0 ? setTimeout(hide, CLEAR_NOTICE_MS) : undefined;
  };
  const hold = (why: "focus" | "pointer", on: boolean) => {
    if (on) holds.add(why);
    else holds.delete(why);
    count();
  };
  const show = () => {
    hide();
    const box = document.createElement("div");
    box.className = "p2d-notice-box";
    const text = document.createElement("span");
    text.textContent = labels.cleared;
    const undo = document.createElement("button");
    undo.type = "button";
    undo.className = "p2d-button p2d-notice-undo";
    undo.textContent = labels.undo;
    undo.disabled = editor.disabled;
    undo.addEventListener("click", () => {
      const hadFocus = activeElementOf(undo) === undo;
      stepHistory(editor, "undo");
      if (hadFocus) focusUndoOfTheApp();
    });
    box.addEventListener("focusin", () => hold("focus", true));
    box.addEventListener("focusout", (event) => {
      if (!box.contains(event.relatedTarget as Node | null)) hold("focus", false);
    });
    box.addEventListener("pointerenter", () => hold("pointer", true));
    box.addEventListener("pointerleave", () => hold("pointer", false));
    box.append(text, undo);
    element.append(box);
    shown = box;
    count();
  };
  const sync = () => {
    const undo = shown?.querySelector("button");
    if (undo) undo.disabled = editor.disabled;
  };

  const stopHiding = onSettled(drawing, (change) => {
    if (Object.keys(change.shapes).length > 0) hide();
  });
  const stop = editor.watch(sync);
  container.append(element);
  return {
    element,
    show,
    destroy() {
      hide();
      stopHiding();
      stop();
      element.remove();
    },
  };
}
