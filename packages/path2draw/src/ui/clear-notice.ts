import { activeElementOf } from "./active-element.ts";
import { el } from "./el.ts";
import { onSettled, type StartedEditor, stepHistory } from "./started-editor.ts";
import type { Part } from "./toolbar.ts";

/** How long the notice after New page stays, in milliseconds. */
export const CLEAR_NOTICE_MS = 6000;

export interface ClearNotice extends Part {
  /** Shows the notice for {@link CLEAR_NOTICE_MS}; a second call starts the time again. */
  show(message?: string): void;
}

/**
 * The notice under the paper after New page: "Started a new page" and an Undo button that brings
 * the shapes back (New page is one undo step). It goes away 6 seconds after it was shown, or after the
 * focus or the pointer left it, and at once when the drawing changes (a stroke, Undo from the
 * button or the keys, Redo). When it goes away with the focus in it, the focus goes to the app, and
 * after its own Undo to the Undo button of the app. `onShownOrHidden` is called at once, for what makes way for it.
 */
export function mountClearNotice(
  container: HTMLElement,
  editor: StartedEditor,
  onShownOrHidden: () => void,
): ClearNotice {
  const { drawing, labels } = editor;
  const element = el("div", "p2d-notice");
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
    if (box) onShownOrHidden();
  };
  const putUp = (box: HTMLElement) => {
    element.append(box);
    shown = box;
    count();
    onShownOrHidden();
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
  const show = (message?: string) => {
    hide();
    const box = el("div", "p2d-notice-box");
    const text = el("span", undefined, message ?? labels.cleared);
    if (message !== undefined) {
      box.append(text);
      putUp(box);
      return;
    }
    const undo = el("button", "p2d-button p2d-notice-undo", labels.undo);
    undo.type = "button";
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
    putUp(box);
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
