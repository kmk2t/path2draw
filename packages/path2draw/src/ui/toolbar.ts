import { el } from "./el.ts";
import { labelText } from "./first-labels.ts";
import type { StartedEditor } from "./started-editor.ts";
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

/** The place of the tools of one group: one button for all, and the ▾ that opens their menu */
export interface Slot {
  shownId: string;
  readonly more: HTMLButtonElement;
  readonly tools: ToolDef[];
  /** What a press on the button of a tool does, once the menus are there */
  readonly presses: Map<HTMLElement, () => void>;
}

export interface Toolbar extends Part {
  readonly radios: ReadonlyMap<string, HTMLInputElement>;
  readonly buttons: ReadonlyMap<string, HTMLElement>;
  readonly slots: ReadonlyMap<string, Slot>;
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
 * and the tools that select) share one button, which shows the one picked last. `mountToolMenus`
 * gives it the menu of them, which the ▾ on its corner opens too. The ▾ button is named by the
 * group: a key of the labels (`"shapes"`), or the text itself.
 */
export function mountToolbar(
  container: HTMLElement,
  editor: StartedEditor,
  options: ToolbarOptions = {},
): Toolbar {
  const { orientation = "horizontal", showLabels = true } = options;
  const name = `p2d-tool-${++toolbars}`;
  const fieldset = el("fieldset", "p2d-root p2d-toolbar");
  fieldset.dataset.orientation = orientation;
  if (!showLabels) fieldset.dataset.labels = "hidden";

  fieldset.append(el("legend", "p2d-visually-hidden", editor.labels.tools));

  const radios = new Map<string, HTMLInputElement>();
  const buttons = new Map<string, HTMLElement>();
  const slots = new Map<string, Slot>();
  const sizes = new Map<string, number>();
  for (const { group } of editor.tools) {
    if (group) sizes.set(group, (sizes.get(group) ?? 0) + 1);
  }

  const makeSlot = (group: string, first: ToolDef): Slot => {
    const text = labelText(editor.labels, group);
    const box = el("div", "p2d-tool-slot");

    const more = el("button", "p2d-tool-more");
    more.type = "button";
    more.title = text;
    more.setAttribute("aria-label", text);
    more.setAttribute("aria-haspopup", "menu");

    box.append(more);
    fieldset.append(box);
    const slot: Slot = { shownId: first.id, more, tools: [], presses: new Map() };
    slots.set(group, slot);
    return slot;
  };

  // The arrow keys and Space click the radio itself, a mouse or a finger what is drawn over it
  const openMenuOnPress = (label: HTMLElement, radio: HTMLInputElement, slot: Slot) => {
    label.addEventListener("click", (event) => {
      if (event.target === radio || editor.disabled) return;
      const press = slot.presses.get(label);
      if (press) press();
      else {
        editor.setTool(radio.value);
        slot.more.click();
      }
    });
  };

  for (const tool of editor.tools) {
    const text = labelText(editor.labels, tool.label);
    const label = el("label", "p2d-tool");
    label.dataset.tool = tool.id;
    label.title = tool.key ? `${text} (${shortcutText(tool.key)})` : text;

    const radio = el("input", "p2d-radio");
    radio.type = "radio";
    radio.name = name;
    radio.value = tool.id;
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
      slot.tools.push(tool);
      slot.more.before(label);
      openMenuOnPress(label, radio, slot);
    } else fieldset.append(label);
  }

  fieldset.addEventListener("click", (event) => {
    const radio = event.target;
    if (radio instanceof HTMLInputElement && radio.checked) editor.setTool(radio.value);
  });

  const stop = editor.watch(() => {
    fieldset.disabled = editor.disabled;
    for (const [id, radio] of radios) radio.checked = id === editor.tool;
    for (const slot of slots.values()) {
      if (slot.tools.some(({ id }) => id === editor.tool)) slot.shownId = editor.tool;
      for (const { id } of slot.tools) {
        const button = buttons.get(id);
        if (button) button.hidden = id !== slot.shownId;
      }
    }
  });

  container.append(fieldset);
  return {
    element: fieldset,
    radios,
    buttons,
    slots,
    destroy() {
      stop();
      fieldset.remove();
    },
  };
}
