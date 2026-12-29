import { el } from "./color-control.ts";
import type { Editor } from "./editor.ts";
import { labelText } from "./labels.ts";
import { bindMenuKeys, bindPopup, hidePopup, isPopupOpen, type Popup } from "./popup.ts";
import { setIcon } from "./svg.ts";
import type { ToolDef } from "./tools.ts";

/**
 * What a part returns: the element it added to the container, and how to take it away.
 */
export interface Part {
  /** The element the part added to the container. */
  readonly element: HTMLElement;
  /** Removes the element and stops following the editor. */
  destroy(): void;
}

/**
 * The options of {@link mountToolbar}.
 */
export interface ToolbarOptions {
  /** How the buttons are laid out. The default is `"horizontal"`, which scrolls sideways when the tools do not fit. */
  orientation?: "horizontal" | "vertical";
  /** False shows the icons only; the names stay for screen readers and in the tooltips. The default is true. */
  showLabels?: boolean;
}

interface Slot {
  shownId: string;
  readonly more: HTMLElement;
  readonly menu: HTMLElement;
  readonly popup: Popup;
}

let toolbars = 0;

const shortcutText = (key: string) =>
  key
    .split("+")
    .map((k) => k.charAt(0).toUpperCase() + k.slice(1))
    .join("+");

/**
 * Adds the tool buttons of the editor to the container: radio buttons that look like buttons, one
 * for each tool, with its icon and its name. Tools with the same `group` (the shapes, the erasers,
 * and the tools that select) share one button, which shows the one picked last. A press of a mouse or
 * a finger on it picks the tool and opens a menu of them, and another press closes it. The ▾ on its
 * corner is the button that opens the menu for the keyboard and screen readers: a press there is a
 * press on the tool. The ▾ button and the menu are named by the group: a key of the labels
 * (`"shapes"`), or the text itself.
 */
export function mountToolbar(
  container: HTMLElement,
  editor: Editor,
  options: ToolbarOptions = {},
): Part {
  const { orientation = "horizontal", showLabels = true } = options;
  const name = `p2d-tool-${++toolbars}`;
  const fieldset = el("fieldset", "p2d-root p2d-toolbar");
  fieldset.dataset.orientation = orientation;
  if (!showLabels) fieldset.dataset.labels = "hidden";

  const legend = el("legend", "p2d-visually-hidden");
  legend.textContent = editor.labels.tools;
  fieldset.append(legend);

  const radios = new Map<string, HTMLInputElement>();
  const buttons = new Map<string, HTMLElement>();
  const items = new Map<string, HTMLButtonElement>();
  const slots = new Map<string, Slot>();
  const sizes = new Map<string, number>();
  for (const { group } of editor.tools) {
    if (group) sizes.set(group, (sizes.get(group) ?? 0) + 1);
  }

  const makeSlot = (group: string, first: ToolDef) => {
    const text = labelText(editor.labels, group);
    const box = el("div", "p2d-tool-slot");

    const more = document.createElement("button");
    more.type = "button";
    more.className = "p2d-tool-more";
    more.title = text;
    more.setAttribute("aria-label", text);
    more.setAttribute("aria-haspopup", "menu");

    const menu = el("div", "p2d-menu p2d-tool-menu");
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", text);
    box.append(more, menu);
    fieldset.append(box);

    const enter = () => items.get(slot.shownId)?.focus();
    const popup = bindPopup(more, menu, `${name}-${group}`, enter);
    const slot: Slot = { shownId: first.id, more, menu, popup };
    bindMenuKeys(more, menu, enter);
    menu.addEventListener("click", (event) => {
      const item = event.target instanceof Element ? event.target.closest("button") : null;
      if (!item) return;
      editor.setTool(item.value);
      hidePopup(menu);
      radios.get(item.value)?.focus();
    });
    slots.set(group, slot);
    return slot;
  };

  // The arrow keys and Space click the radio itself, a mouse or a finger what is drawn over it
  const openMenuOnPress = (label: HTMLElement, radio: HTMLInputElement, slot: Slot) => {
    slot.popup.addFallbackPressArea(label);
    let wasOpen = false;
    label.addEventListener("pointerdown", () => {
      wasOpen = isPopupOpen(slot.menu);
    });
    label.addEventListener("click", (event) => {
      if (event.target === radio || editor.disabled) return;
      if (wasOpen) hidePopup(slot.menu);
      else {
        editor.setTool(radio.value);
        slot.more.click();
      }
      wasOpen = false;
    });
  };

  for (const tool of editor.tools) {
    const text = labelText(editor.labels, tool.label);
    const label = el("label", "p2d-tool");
    label.dataset.tool = tool.id;
    label.title = tool.key ? `${text} (${shortcutText(tool.key)})` : text;

    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = name;
    radio.value = tool.id;
    radio.className = "p2d-radio";
    if (tool.key) radio.setAttribute("aria-keyshortcuts", shortcutText(tool.key));
    radios.set(tool.id, radio);
    buttons.set(tool.id, label);

    const face = el("span", "p2d-tool-face");
    const icon = el("span", "p2d-icon");
    setIcon(icon, tool.icon);
    const caption = el("span", "p2d-tool-label");
    const group = tool.group;
    const size = group ? (sizes.get(group) ?? 0) : 0;
    const namedByGroup = group === "erasers" || (group === "shapes" && size > 1);
    caption.textContent = namedByGroup ? labelText(editor.labels, group) : text;
    if (namedByGroup) radio.setAttribute("aria-label", `${caption.textContent}: ${text}`);
    face.append(icon, caption);

    label.append(radio, face);
    if (group && size > 1) {
      const slot = slots.get(group) ?? makeSlot(group, tool);
      const item = document.createElement("button");
      item.type = "button";
      item.value = tool.id;
      item.tabIndex = -1;
      item.setAttribute("role", "menuitemradio");
      item.append(icon.cloneNode(true), text);
      if (tool.key) {
        // The key of the tool, where one looks for the tool. It is for the eye: a screen reader is
        // told it by aria-keyshortcuts
        const key = el("kbd", "p2d-key", shortcutText(tool.key));
        key.setAttribute("aria-hidden", "true");
        item.append(key);
        item.setAttribute("aria-keyshortcuts", shortcutText(tool.key));
      }
      slot.menu.append(item);
      items.set(tool.id, item);
      slot.more.before(label);
      openMenuOnPress(label, radio, slot);
    } else fieldset.append(label);
  }

  fieldset.addEventListener("click", (event) => {
    const radio = event.target;
    if (radio instanceof HTMLInputElement && radio.checked) editor.setTool(radio.value);
  });

  // The mark of the chosen tool slides from the tool before to the new one. It is the ::before of
  // the face, and the style sheet says how long it takes and how it eases: no time where less motion is asked for
  let marked: string | undefined;
  const slide = (from: string | undefined, to: string) => {
    const [old, now] = [from, to].map((id) =>
      id === undefined
        ? null
        : (buttons.get(id)?.querySelector<HTMLElement>(".p2d-tool-face") ?? null),
    );
    const label = buttons.get(to);
    if (!old || !now || !label || old === now || typeof now.animate !== "function") return;
    const [a, b] = [old.getBoundingClientRect(), now.getBoundingClientRect()];
    const mark = getComputedStyle(now, "::before");
    const time = Number.parseFloat(mark.transitionDuration) * 1000;
    if (!(time > 0) || a.width === 0 || b.width === 0) return;
    label.dataset.p2dSliding = "";
    const done = () => delete label.dataset.p2dSliding;
    const moving = now.animate(
      [
        {
          transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`,
        },
        { transform: "none" },
      ],
      { duration: time, easing: mark.transitionTimingFunction, pseudoElement: "::before" },
    );
    moving.addEventListener("finish", done);
    moving.addEventListener("cancel", done);
  };

  const stop = editor.watch(() => {
    fieldset.disabled = editor.disabled;
    const before = marked;
    marked = editor.tool;
    for (const [id, radio] of radios) radio.checked = id === editor.tool;
    for (const [id, item] of items) item.setAttribute("aria-checked", String(id === editor.tool));
    for (const slot of slots.values()) {
      if (slot.menu.contains(items.get(editor.tool) ?? null)) slot.shownId = editor.tool;
      for (const [id, item] of items) {
        const button = buttons.get(id);
        if (button && slot.menu.contains(item)) button.hidden = id !== slot.shownId;
      }
    }
    if (before !== undefined && before !== marked) slide(before, marked);
  });

  container.append(fieldset);
  return {
    element: fieldset,
    destroy() {
      stop();
      fieldset.remove();
    },
  };
}
