import { activeElementOf } from "./active-element.ts";
import { el } from "./el.ts";
import { type Inspector, SETTINGS_TABS, type SettingsTab } from "./inspector.ts";
import type { Labels } from "./labels.ts";
import { isShown } from "./popup.ts";

export interface SettingsTabs {
  readonly panel: HTMLElement;
  readonly title: HTMLElement;
  show(tab: SettingsTab | undefined): void;
  focusTab(): void;
  focusFirstField(): void;
  focusColor(): boolean;
  sync(disabled: boolean): void;
}

let mounted = 0;

export function makeSettingsTabs(
  inspector: Inspector,
  labels: Labels,
  closeButton: HTMLElement,
  onNothingSelected: () => void,
): SettingsTabs {
  const id = `p2d-settings-${++mounted}`;
  const head = el("div", "p2d-settings-head");
  const list = el("div", "p2d-settings-tabs");
  list.setAttribute("role", "tablist");
  list.setAttribute("aria-label", labels.selectionSettings);
  head.append(list, closeButton);
  const panel = el("div", "p2d-settings");
  panel.append(inspector.element);

  const names: Record<SettingsTab, string> = {
    style: labels.styleTab,
    effects: labels.effects,
    motion: labels.motion,
    position: labels.positionTab,
  };
  const buttons = new Map<SettingsTab, HTMLButtonElement>();
  for (const tab of SETTINGS_TABS) {
    const button = el("button", "p2d-settings-tab", names[tab]);
    button.type = "button";
    button.id = `${id}-${tab}`;
    button.setAttribute("role", "tab");
    button.addEventListener("click", () => {
      show(tab);
      button.focus();
    });
    buttons.set(tab, button);
    list.append(button);
  }

  let shown: SettingsTab | undefined;
  const show = (tab: SettingsTab | undefined) => {
    const changed = tab !== shown;
    shown = tab;
    inspector.showOnly(tab);
    if (!tab) {
      head.remove();
      panel.removeAttribute("role");
      panel.removeAttribute("aria-labelledby");
      return;
    }
    if (!head.isConnected) panel.before(head);
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", `${id}-${tab}`);
    const available = inspector.tabs();
    for (const [name, button] of buttons) {
      button.hidden = !available.includes(name);
      button.setAttribute("aria-selected", String(name === tab));
      button.tabIndex = name === tab ? 0 : -1;
    }
    if (!changed) return;
    for (const scroller of [inspector.element, panel.parentElement]) {
      if (scroller) scroller.scrollTop = 0;
    }
  };
  const focusTab = () => {
    if (shown) buttons.get(shown)?.focus({ preventScroll: true });
  };

  list.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !shown) return;
    const available = inspector.tabs();
    const at = available.indexOf(shown);
    const to = {
      ArrowRight: at + 1,
      ArrowLeft: at - 1,
      Home: 0,
      End: available.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    show(available[(to + available.length) % available.length]);
    focusTab();
  });

  return {
    panel,
    title: inspector.title,
    show,
    focusTab,
    focusColor: inspector.focusColor,
    focusFirstField() {
      const fields = panel.querySelectorAll<HTMLElement>("input:enabled, select:enabled");
      const first = [...fields].find(isShown);
      if (first) first.focus({ preventScroll: true });
      else focusTab();
    },
    sync(disabled) {
      for (const button of buttons.values()) button.disabled = disabled;
      if (!shown) return;
      const available = inspector.tabs();
      if (available.length === 0) {
        onNothingSelected();
        return;
      }
      const active = activeElementOf(panel);
      const isStillThere = available.includes(shown);
      show(isStillThere ? shown : "style");
      const lostItsField = active instanceof HTMLElement && panel.contains(active);
      if (!isStillThere || (lostItsField && !isShown(active))) focusTab();
    },
  };
}
