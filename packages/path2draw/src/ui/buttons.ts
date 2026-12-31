import { el } from "./color-control.ts";
import type { Editor } from "./editor.ts";
import { activeElementOf } from "./popup.ts";
import { type IconSpec, setIcon } from "./svg.ts";
import type { Part } from "./toolbar.ts";

export interface ButtonFace {
  name: string;
  title?: string;
  icon?: IconSpec;
  text?: string;
  caption?: string;
}

export interface ButtonSpec extends ButtonFace {
  currentFace?(): ButtonFace | undefined;
  disabled(): boolean;
  worksInADisabledEditor?: boolean;
  pressed?(): boolean;
  hidden?(): boolean;
  click(button: HTMLButtonElement): void | Promise<void>;
}

export interface ButtonGroup {
  kind: string;
  legend: string;
  buttons: ButtonSpec[];
  focusedButtonHides?(): void;
  /** The button with the focus can no longer be pressed, though the editor is not disabled */
  focusedButtonTurnsOff?(button: HTMLButtonElement): void;
}

export const isMac = (): boolean => /mac|iphone|ipad/i.test(navigator.platform);

export const shortcutHint = (name: string, keys: string): string =>
  `${name} (${isMac() ? `⌘${keys.replace("Shift+", "⇧")}` : `Ctrl+${keys}`})`;

/**
 * The short word on a button. Voice control finds a button by the word on it, so a word that is
 * not in the name of the button gives way to the name.
 */
export const createCaption = (name: string, caption: string): HTMLElement =>
  el("span", "p2d-caption", name.toLowerCase().includes(caption.toLowerCase()) ? caption : name);

function show(button: HTMLButtonElement, { name, title, icon, text, caption }: ButtonFace): void {
  button.title = title ?? name;
  button.setAttribute("aria-label", name);
  button.replaceChildren();
  if (icon) {
    const box = el("span", "p2d-icon");
    setIcon(box, icon);
    button.append(box);
  }
  if (caption) button.append(createCaption(name, caption));
  else if (text || !icon) button.append(text ?? name);
}

export function mountButtons(
  container: HTMLElement,
  editor: Editor,
  group: ButtonGroup,
): Part & { sync(): void; buttonOf(spec: ButtonSpec): HTMLButtonElement | undefined } {
  const element = el("div", `p2d-root p2d-${group.kind}`);
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", group.legend);

  const buttons = group.buttons.map((spec) => {
    const button = el("button", "p2d-button");
    button.type = "button";
    show(button, spec);
    button.addEventListener("click", () => spec.click(button));
    element.append(button);
    return [spec, button] as const;
  });

  const sync = () => {
    for (const [spec, button] of buttons) {
      const face = spec.currentFace?.();
      if (face && face.name !== button.getAttribute("aria-label")) show(button, face);
      const off = (editor.disabled && !spec.worksInADisabledEditor) || spec.disabled();
      const turnsOffWithFocus =
        off && !button.disabled && !editor.disabled && activeElementOf(button) === button;
      button.disabled = off;
      if (turnsOffWithFocus) group.focusedButtonTurnsOff?.(button);
      if (spec.pressed) button.setAttribute("aria-pressed", String(spec.pressed()));
      if (spec.hidden && !editor.disabled) {
        const hadFocus = activeElementOf(button) === button;
        button.hidden = spec.hidden();
        if (hadFocus && button.hidden) group.focusedButtonHides?.();
      }
    }
  };
  const stop = editor.watch(sync);

  container.append(element);
  return {
    element,
    sync,
    buttonOf: (spec) => buttons.find(([its]) => its === spec)?.[1],
    destroy() {
      stop();
      element.remove();
    },
  };
}
