import type { Editor } from "./editor.ts";
import { el } from "./el.ts";
import { labelText } from "./first-labels.ts";
import { bindMenuKeys, bindPopup, hidePopup, isPopupOpen } from "./popup.ts";
import type { Part, Toolbar } from "./toolbar.ts";

let menus = 0;

/**
 * Gives each button of several tools its menu. A press of a mouse or a finger on the button picks
 * the tool and opens the menu, and another press closes it. The ▾ on its corner is the button that
 * opens the menu for the keyboard and screen readers: a press there is a press on the tool.
 */
export function mountToolMenus(toolbar: Toolbar, editor: Editor): Omit<Part, "element"> {
  const items = new Map<string, HTMLButtonElement>();
  const stops = [...toolbar.slots.values()].map((slot) => {
    const { more } = slot;
    const menu = el("div", "p2d-menu p2d-tool-menu");
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", more.title);
    more.after(menu);

    const enter = () => items.get(slot.shownId)?.focus();
    const popup = bindPopup(more, menu, `p2d-tools-${++menus}`, enter);
    bindMenuKeys(more, menu, enter);
    menu.addEventListener("click", (event) => {
      const item = event.target instanceof Element ? event.target.closest("button") : null;
      if (!item) return;
      editor.setTool(item.value);
      hidePopup(menu);
      toolbar.radios.get(item.value)?.focus();
    });
    for (const tool of slot.tools) {
      const label = toolbar.buttons.get(tool.id) as HTMLElement;
      const item = el("button");
      item.type = "button";
      item.value = tool.id;
      item.tabIndex = -1;
      item.setAttribute("role", "menuitemradio");
      const icon = label.querySelector(".p2d-icon") as HTMLElement;
      item.append(icon.cloneNode(true), labelText(editor.labels, tool.label));
      menu.append(item);
      items.set(tool.id, item);

      popup.addFallbackPressArea(label);
      let wasOpen = false;
      label.addEventListener("pointerdown", () => {
        wasOpen = isPopupOpen(menu);
      });
      slot.presses.set(label, () => {
        if (wasOpen) hidePopup(menu);
        else {
          editor.setTool(tool.id);
          more.click();
        }
        wasOpen = false;
      });
    }
    return () => menu.remove();
  });
  stops.push(
    editor.watch(() => {
      for (const [id, item] of items) item.setAttribute("aria-checked", String(id === editor.tool));
    }),
  );
  return {
    destroy() {
      for (const stop of stops) stop();
    },
  };
}
