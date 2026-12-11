import type { Editor } from "./editor.ts";
import { type IconSpec, setIcon } from "./svg.ts";
import type { Part } from "./toolbar.ts";

export interface ButtonSpec {
  name: string;
  title?: string;
  icon?: IconSpec;
  text?: string;
  disabled(): boolean;
  click(): void | Promise<void>;
}

export interface ButtonGroup {
  kind: string;
  legend: string;
  buttons: ButtonSpec[];
}

export const isMac = (): boolean => /mac|iphone|ipad/i.test(navigator.platform);

export const shortcutHint = (name: string, keys: string): string =>
  `${name} (${isMac() ? `⌘${keys.replace("Shift+", "⇧")}` : `Ctrl+${keys}`})`;

export function mountButtons(
  container: HTMLElement,
  editor: Editor,
  group: ButtonGroup,
): Part & { sync(): void } {
  const element = document.createElement("div");
  element.className = `p2d-root p2d-${group.kind}`;
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", group.legend);

  const buttons = group.buttons.map((spec) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "p2d-button";
    button.title = spec.title ?? spec.name;
    button.setAttribute("aria-label", spec.name);
    if (spec.icon) {
      const icon = document.createElement("span");
      icon.className = "p2d-icon";
      setIcon(icon, spec.icon);
      button.append(icon);
    } else {
      button.textContent = spec.text ?? spec.name;
    }
    button.addEventListener("click", () => spec.click());
    element.append(button);
    return [spec, button] as const;
  });

  const sync = () => {
    for (const [spec, button] of buttons) {
      button.disabled = editor.disabled || spec.disabled();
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
