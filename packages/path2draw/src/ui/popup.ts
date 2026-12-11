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
  const at = trigger.getBoundingClientRect();
  const size = panel.getBoundingClientRect();
  const below = at.bottom + size.height <= innerHeight;
  panel.style.top = `${Math.max(0, below ? at.bottom : at.top - size.height)}px`;
  panel.style.left = `${Math.max(0, Math.min(at.left, innerWidth - size.width))}px`;
}

/**
 * Makes the button open and close the panel, a popover that closes on a press outside and on
 * Escape: with `commandfor` where the browser has it, with a click otherwise (and a fallback when
 * the Popover API is absent). Escape in the panel gives the focus back to the button and goes no
 * further, so a dialog around the app stays open. `aria-expanded` of the button follows the
 * panel. Where CSS anchor positioning is missing, the panel is put under the button (above it when
 * there is no room). `onOpen` is called once the panel is open.
 */
export function bindPopup(
  trigger: HTMLButtonElement,
  panel: HTMLElement,
  id: string,
  onOpen?: () => void,
): void {
  panel.id = id;
  panel.setAttribute("popover", "auto");
  trigger.setAttribute("aria-expanded", "false");
  if (canPopover()) {
    trigger.setAttribute("commandfor", id);
    trigger.setAttribute("command", "toggle-popover");
    if (!canInvoke()) trigger.addEventListener("click", () => panel.togglePopover());
    panel.addEventListener("toggle", (event) => {
      const open = (event as ToggleEvent).newState === "open";
      trigger.setAttribute("aria-expanded", String(open));
      if (!open) return;
      if (!canAnchor()) positionPopup(trigger, panel);
      onOpen?.();
    });
  } else {
    panel.hidden = true;
    const doc = panel.ownerDocument;
    const onPointerDown = (event: Event) => {
      const path = event.composedPath();
      if (!path.includes(panel) && !path.includes(trigger)) close();
    };
    const close = () => {
      if (!panel.hasAttribute("data-p2d-open")) return;
      panel.hidden = true;
      panel.removeAttribute("data-p2d-open");
      trigger.setAttribute("aria-expanded", "false");
      doc.removeEventListener("pointerdown", onPointerDown, true);
      if (activeFallbackClose === close) activeFallbackClose = undefined;
    };
    const open = () => {
      if (panel.hasAttribute("data-p2d-open")) return;
      activeFallbackClose?.();
      activeFallbackClose = close;
      panel.hidden = false;
      panel.setAttribute("data-p2d-open", "");
      trigger.setAttribute("aria-expanded", "true");
      positionPopup(trigger, panel);
      doc.addEventListener("pointerdown", onPointerDown, true);
      onOpen?.();
    };
    fallbackClosers.set(panel, close);
    trigger.addEventListener("click", () => {
      if (panel.hasAttribute("data-p2d-open")) close();
      else open();
    });
  }
  panel.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    hidePopup(panel);
    trigger.focus();
  });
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
    const all = [...menu.querySelectorAll("button")];
    const at = all.indexOf(activeElementOf(menu) as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    all[(to + all.length) % all.length]?.focus();
  });
}
