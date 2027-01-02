const canPopover = () =>
  typeof HTMLElement !== "undefined" &&
  "popover" in HTMLElement.prototype &&
  typeof HTMLElement.prototype.showPopover === "function";
const canInvoke = () => "commandForElement" in HTMLButtonElement.prototype;
const canAnchor = () => typeof CSS !== "undefined" && CSS.supports("position-area", "block-end");

const fallbackClosers = new WeakMap<HTMLElement, () => void>();
let activeFallbackClose: (() => void) | undefined;

export function activeElementOf(node: Node): Element | null {
  const root = node.getRootNode();
  return "activeElement" in root ? (root as Document | ShadowRoot).activeElement : null;
}

export function hidePopup(panel: HTMLElement): void {
  if (canPopover()) {
    panel.hidePopover();
  } else {
    fallbackClosers.get(panel)?.();
  }
}

export function isPopupOpen(panel: HTMLElement): boolean {
  return canPopover() ? panel.matches(":popover-open") : panel.hasAttribute("data-p2d-open");
}

function positionPopup(trigger: HTMLButtonElement, panel: HTMLElement): void {
  const prefersAbove = panel.dataset.p2dSide === "above";
  const at = trigger.getBoundingClientRect();
  const size = panel.getBoundingClientRect();
  const fitsAbove = at.top - size.height >= 0;
  const below = at.bottom + size.height <= innerHeight && !(prefersAbove && fitsAbove);
  panel.style.top = `${Math.max(0, below ? at.bottom : at.top - size.height)}px`;
  panel.style.left = `${Math.max(0, Math.min(at.left, innerWidth - size.width))}px`;
}

export interface Popup {
  addTrigger(button: HTMLButtonElement): void;
  addFallbackPressArea(area: HTMLElement): void;
  opener(): HTMLButtonElement;
  /** Opens the panel beside the button, also when the button itself opens something else */
  open(): void;
}

export const isShown = (element: HTMLElement): boolean => element.getClientRects().length > 0;

/**
 * Makes the button open and close the panel, a popover that closes on a press outside and on
 * Escape: with `commandfor` where the browser has it, with a click otherwise (and a fallback when
 * the Popover API is absent). Escape in the panel gives the focus back to the button and goes no
 * further, so a dialog around the app stays open. `aria-expanded` of the button follows the
 * panel. Where CSS anchor positioning is missing, the panel is put under the button (above it when
 * there is no room). `onOpen` is called once the panel is open. With `opensOnPress: false` a press
 * of the button does nothing here: the panel opens with `open()` of what this returns.
 */
export function bindPopup(
  trigger: HTMLButtonElement,
  panel: HTMLElement,
  id: string,
  onOpen?: () => void,
  { opensOnPress = true, onClose }: { opensOnPress?: boolean; onClose?: () => void } = {},
): Popup {
  panel.id = id;
  panel.setAttribute("popover", "auto");
  let opener = trigger;
  const triggers: HTMLButtonElement[] = [];
  const pressAreas: HTMLElement[] = [];
  const showExpanded = (open: boolean) => {
    for (const button of triggers) {
      button.setAttribute("aria-expanded", String(open && button === opener));
    }
  };
  let toggle: () => void;
  let openNow: () => void;
  if (canPopover()) {
    toggle = () => panel.togglePopover();
    // With the button as its source, the panel is placed beside it
    openNow = () => panel.showPopover({ source: opener });
    panel.addEventListener("toggle", (event) => {
      const open = (event as ToggleEvent).newState === "open";
      showExpanded(open);
      if (!open) return onClose?.();
      if (!canAnchor() || !canInvoke()) positionPopup(opener, panel);
      onOpen?.();
    });
  } else {
    panel.hidden = true;
    const doc = panel.ownerDocument;
    const onPointerDown = (event: Event) => {
      const path = event.composedPath();
      const inside = [panel, opener, ...pressAreas].some((part) => path.includes(part));
      if (!inside) close();
    };
    const close = () => {
      if (!panel.hasAttribute("data-p2d-open")) return;
      panel.hidden = true;
      panel.removeAttribute("data-p2d-open");
      showExpanded(false);
      doc.removeEventListener("pointerdown", onPointerDown, true);
      if (activeFallbackClose === close) activeFallbackClose = undefined;
      onClose?.();
    };
    const open = () => {
      if (panel.hasAttribute("data-p2d-open")) return;
      activeFallbackClose?.();
      activeFallbackClose = close;
      panel.hidden = false;
      panel.setAttribute("data-p2d-open", "");
      showExpanded(true);
      positionPopup(opener, panel);
      doc.addEventListener("pointerdown", onPointerDown, true);
      onOpen?.();
    };
    fallbackClosers.set(panel, close);
    openNow = open;
    toggle = () => (panel.hasAttribute("data-p2d-open") ? close() : open());
  }
  const bind = (button: HTMLButtonElement) => {
    triggers.push(button);
    button.setAttribute("aria-expanded", "false");
    button.addEventListener("click", () => {
      if (button === opener) return;
      if (isPopupOpen(panel)) hidePopup(panel);
      opener = button;
    });
    if (canPopover() && canInvoke()) {
      button.setAttribute("commandfor", id);
      button.setAttribute("command", "toggle-popover");
    } else button.addEventListener("click", toggle);
  };
  if (opensOnPress) bind(trigger);
  panel.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    hidePopup(panel);
    (isShown(opener) ? opener : trigger).focus();
  });
  return {
    addTrigger: bind,
    addFallbackPressArea: (area) => pressAreas.push(area),
    opener: () => opener,
    open: openNow,
  };
}

/**
 * The keys of a menu: ArrowDown and ArrowUp move between its buttons and go round, Home and End
 * go to the first and the last, and Tab closes it. ArrowDown on the button that opens the menu
 * opens it, and calls `enter` to move the focus into it.
 */
export function bindMenuKeys(trigger: HTMLButtonElement, menu: HTMLElement, enter: () => void) {
  trigger.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    if (isPopupOpen(menu)) enter();
    else trigger.click();
  });
  menu.addEventListener("keydown", (event) => {
    if (event.key === "Tab") hidePopup(menu);
    const all = [...menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
    const at = all.indexOf(activeElementOf(menu) as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    all[(to + all.length) % all.length]?.focus();
  });
}

/**
 * The letters of a menu, as the menus of the system and `<menulist>` have them: a letter moves the
 * focus to the next item that starts with it, and goes round. No letter goes further, so none picks
 * a tool behind the menu. The menus of the tools leave this out: there the letters pick tools.
 */
export function bindMenuLetters(menu: HTMLElement) {
  menu.addEventListener("keydown", (event) => {
    const { key, ctrlKey, metaKey, altKey, isComposing } = event;
    if (ctrlKey || metaKey || altKey || isComposing || !/^\p{L}$/u.test(key)) return;
    event.preventDefault();
    const all = [...menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
    const at = all.indexOf(activeElementOf(menu) as HTMLButtonElement);
    const letter = key.toLowerCase();
    [...all.slice(at + 1), ...all.slice(0, at + 1)]
      .find((item) => item.textContent.trim().toLowerCase().startsWith(letter))
      ?.focus();
  });
}
