import { mountButtons, shortcutHint } from "./buttons.ts";
import { inkBox } from "./drawn.ts";
import type { Editor } from "./editor.ts";
import { groupActionOf } from "./groups.ts";
import { activeElementOf } from "./popup.ts";
import { unitsPerPixelOf } from "./shortcuts.ts";
import { createSvgIcon, TRASH } from "./svg.ts";
import type { Part } from "./toolbar.ts";
import { findTool } from "./tools.ts";

const FRAME_AND_HANDLES_REACH_CSS_PX = 14;

function focusOnce(canvas: HTMLCanvasElement): void {
  if (!canvas.hasAttribute("tabindex")) {
    canvas.tabIndex = -1;
    canvas.addEventListener("blur", () => canvas.removeAttribute("tabindex"), { once: true });
  }
  canvas.focus({ preventScroll: true });
}

export function mountSelectionBar(
  stage: HTMLElement,
  editor: Editor,
  canvas: HTMLCanvasElement,
  duplicate: () => void,
): Part {
  const { drawing, labels } = editor;
  const groupFaces = {
    group: {
      name: labels.group,
      title: shortcutHint(labels.group, "G"),
      icon: () =>
        createSvgIcon("M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5M7 7h7v7H7zM14 10h3v7h-7v-3"),
      text: labels.group,
    },
    ungroup: {
      name: labels.ungroup,
      title: shortcutHint(labels.ungroup, "Shift+G"),
      icon: () => createSvgIcon("M3 3h9v9H3zM12 12h9v9h-9z"),
      text: labels.ungroup,
    },
  };
  const part = mountButtons(stage, editor, {
    kind: "selection",
    legend: labels.selectionActions,
    focusedButtonHides: () => focusOnce(canvas),
    buttons: [
      {
        name: labels.addToSelection,
        icon: () => createSvgIcon("M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 8v8M8 12h8"),
        text: labels.addToSelection,
        disabled: () => false,
        pressed: () => !!editor.adding,
        hidden: () => editor.adding === undefined,
        click: () => editor.setAdding(!editor.adding),
      },
      {
        ...groupFaces.group,
        currentFace: () => {
          const action = groupActionOf(drawing);
          return action && groupFaces[action];
        },
        disabled: () => false,
        hidden: () => !groupActionOf(drawing),
        click: () => {
          const action = groupActionOf(drawing);
          if (action) drawing[action](drawing.selection.ids);
        },
      },
      {
        name: labels.duplicate,
        title: shortcutHint(labels.duplicate, "D"),
        icon: () => createSvgIcon("M8 8h12v12H8zM16 8V4H4v12h4"),
        text: labels.duplicate,
        disabled: () => false,
        click: duplicate,
      },
      {
        name: labels.delete,
        icon: () => createSvgIcon(TRASH),
        text: labels.delete,
        disabled: () => false,
        click: () => {
          drawing.remove(drawing.selection.ids);
          focusOnce(canvas);
        },
      },
    ],
  });
  const { element } = part;

  const isUnderTheBar = (): boolean => {
    const unitsPerPixel = unitsPerPixelOf(drawing, canvas);
    const box = inkBox(drawing.selection.shapes);
    if (!box || !(unitsPerPixel > 0)) return false;
    const view = canvas.getBoundingClientRect();
    const start = drawing.pointOf({ clientX: view.left, clientY: view.top });
    const left = view.left + (box.x - start.x) / unitsPerPixel;
    const top = view.top + (box.y - start.y) / unitsPerPixel;
    const bar = element.getBoundingClientRect();
    const reach = FRAME_AND_HANDLES_REACH_CSS_PX;
    return (
      left - reach < bar.right &&
      left + box.width / unitsPerPixel + reach > bar.left &&
      top - reach < bar.bottom &&
      top + box.height / unitsPerPixel + reach > bar.top
    );
  };

  const pressing = new Set<number>();
  let sideChosenFor = "";
  const sync = () => {
    const ids = drawing.selection.ids.join();
    const shows = ids !== "" && !!findTool(editor.tools, editor.tool)?.selects;
    const hadFocus = element.contains(activeElementOf(element));
    element.hidden = !shows || pressing.size > 0;
    if (!shows) sideChosenFor = "";
    if (element.hidden) {
      if (hadFocus && pressing.size === 0) focusOnce(canvas);
    } else if (ids !== sideChosenFor) {
      sideChosenFor = ids;
      element.dataset.side = "bottom";
      if (isUnderTheBar()) element.dataset.side = "top";
    }
  };

  const events = new AbortController();
  const { signal } = events;
  canvas.addEventListener(
    "pointerdown",
    (event) => {
      pressing.add(event.pointerId);
      sync();
    },
    { signal },
  );
  for (const type of ["pointerup", "pointercancel"] as const) {
    window.addEventListener(
      type,
      (event) => {
        if (!pressing.delete(event.pointerId) || pressing.size > 0) return;
        sideChosenFor = "";
        sync();
      },
      { signal },
    );
  }
  const stop = editor.watch(sync);
  return {
    element,
    destroy() {
      events.abort();
      stop();
      part.destroy();
    },
  };
}
