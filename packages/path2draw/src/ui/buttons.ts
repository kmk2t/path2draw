import { el } from "./color-control.ts";
import type { Editor } from "./editor.ts";
import { activeElementOf } from "./popup.ts";
import { type IconSpec, setIcon } from "./svg.ts";
import type { Part } from "./toolbar.ts";

export interface ButtonSpec {
  name: string;
  title?: string;
  icon?: IconSpec;
  text?: string;
  disabled(): boolean;
  pressed?(): boolean;
  hidden?(): boolean;
  click(): void | Promise<void>;
}

export interface ButtonGroup {
  kind: string;
  legend: string;
  buttons: ButtonSpec[];
  focusedButtonHides?(): void;
}

export const isMac = (): boolean => /mac|iphone|ipad/i.test(navigator.platform);

export const shortcutHint = (name: string, keys: string): string =>
  `${name} (${isMac() ? `⌘${keys.replace("Shift+", "⇧")}` : `Ctrl+${keys}`})`;

export function mountButtons(
  container: HTMLElement,
  editor: Editor,
  group: ButtonGroup,
): Part & { sync(): void } {
  const element = el("div", `p2d-root p2d-${group.kind}`);
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", group.legend);

  const buttons = group.buttons.map((spec) => {
    const button = el("button", "p2d-button");
    button.type = "button";
    button.title = spec.title ?? spec.name;
    button.setAttribute("aria-label", spec.name);
    if (spec.icon) {
      const icon = el("span", "p2d-icon");
      setIcon(icon, spec.icon);
      button.append(icon);
    }
    if (spec.text || !spec.icon) button.append(spec.text ?? spec.name);
    button.addEventListener("click", () => spec.click());
    element.append(button);
    return [spec, button] as const;
  });

  const sync = () => {
    for (const [spec, button] of buttons) {
      button.disabled = editor.disabled || spec.disabled();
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
    destroy() {
      stop();
      element.remove();
    },
  };
}
