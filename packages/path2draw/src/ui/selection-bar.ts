import type { ShapeData } from "../index.ts";
import { placeBar } from "./bar-place.ts";
import { type ButtonSpec, mountButtons, shortcutHint } from "./buttons.ts";
import { BESIDE_A_BAR_CSS_PX, type Edges } from "./clear-room.ts";
import { el } from "./color-control.ts";
import type { Editor } from "./editor.ts";
import { focusAlsoInSafari, focusOnce } from "./focus.ts";
import { groupActionOf, motionTargetOf, selectedPartsOf } from "./groups.ts";
import { canEditForm, type MorphForms, morphFormsOf, morphPairOf } from "./morph.ts";
import type { PaintButton } from "./paint.ts";
import type { Palette } from "./palette.ts";
import { activeElementOf } from "./popup.ts";
import { coloredShape, setSwatch } from "./radios.ts";
import { ALIGN_ICON, mountSelectionAlign } from "./selection-align.ts";
import { selectionOnCanvas } from "./selection-on-canvas.ts";
import { mountSelectionSize, textsIfOnlyTextsAreSelected } from "./selection-size.ts";
import { createSvgIcon, TRASH } from "./svg.ts";
import type { Part } from "./toolbar.ts";
import { findTool } from "./tools.ts";

const BESIDE_A_SCROLL_BAR_AND_A_FINGER_CSS_PX = 20;
const LOST_BY_ROUNDING_CSS_PX = 0.5;

export interface SelectionBarOptions {
  duplicate(): void;
  uncoveredCanvas(): Edges;
  notice?: HTMLElement | undefined;
  colors?: { readonly paint: PaintButton; readonly palette: Palette } | undefined;
  openStyle?: ((opener: HTMLElement) => void) | undefined;
  convert?: { readonly isOpen: boolean; open(opener: HTMLElement): void } | undefined;
  openEffects?: ((opener: HTMLElement) => void) | undefined;
  openMotion?: ((opener: HTMLElement) => void) | undefined;
  settingsAreOpen(): boolean;
}

export interface SelectionBar extends Part {
  place(): void;
  sync(): void;
}

export function mountSelectionBar(
  stage: HTMLElement,
  editor: Editor,
  canvas: HTMLCanvasElement,
  options: SelectionBarOptions,
): SelectionBar {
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
  const { colors, openStyle, convert, notice, openEffects, openMotion } = options;
  const shownColor = (): { target: "stroke" | "fill"; color: string | undefined } => {
    const { fillStyle, strokeStyle } = coloredShape(editor)?.style ?? {};
    return fillStyle === undefined
      ? { target: "stroke", color: strokeStyle }
      : { target: "fill", color: fillStyle };
  };
  const duplicateSpec: ButtonSpec = {
    name: labels.duplicate,
    title: shortcutHint(labels.duplicate, "D"),
    icon: () => createSvgIcon("M8 8h12v12H8zM16 8V4H4v12h4"),
    text: labels.duplicate,
    disabled: () => false,
    click: options.duplicate,
  };
  const alignSpec: ButtonSpec = {
    name: labels.align,
    icon: () => createSvgIcon(ALIGN_ICON),
    text: labels.align,
    disabled: () => selectedPartsOf(drawing).length < 2,
    click: () => {},
  };
  const isEditing = (form: ShapeData | undefined) =>
    !!editor.points?.on && drawing.selection.ids[0] === form?.id;
  const formSpec = (which: keyof MorphForms, name: string, icon: string): ButtonSpec => ({
    name,
    icon: () => createSvgIcon(icon),
    text: name,
    disabled: () => !canEditForm(drawing, morphFormsOf(drawing)?.[which]),
    pressed: () => isEditing(morphFormsOf(drawing)?.[which]),
    hidden: () => !editor.points || !morphFormsOf(drawing),
    click: (button) => {
      focusAlsoInSafari(button);
      const forms = morphFormsOf(drawing);
      if (!forms) return;
      const wasEditing = isEditing(forms[which]);
      editor.points?.leave();
      if (wasEditing) {
        drawing.select([forms.before.id, forms.after.id]);
        return;
      }
      drawing.select([forms[which].id]);
      editor.points?.enter();
    },
  });
  const textSizeSpec: ButtonSpec = {
    name: labels.textSize,
    icon: () => createSvgIcon("M2.5 19 8.5 4l6 15M4.7 14h7.6M15.5 19l3-8 3 8M16.6 16.5h3.8"),
    text: labels.textSize,
    disabled: () => false,
    hidden: () => textsIfOnlyTextsAreSelected(editor).length === 0,
    click: () => {},
  };
  const part = mountButtons(stage, editor, {
    kind: "selection",
    legend: labels.selectionActions,
    focusedButtonHides: () => focusOnce(canvas),
    focusedButtonTurnsOff: () => focusOnce(canvas),
    buttons: [
      ...(colors
        ? [
            {
              name: labels.colors,
              disabled: () => false,
              hidden: () => !coloredShape(editor),
              click: (button: HTMLButtonElement) => {
                if (openStyle) {
                  focusAlsoInSafari(button);
                  openStyle(button);
                } else colors.palette.setTarget(shownColor().target);
              },
            },
          ]
        : []),
      {
        name: labels.shapePoints,
        icon: () =>
          createSvgIcon(
            "M5.5 16.5 10 8.5M13.5 8l5 6M6.5 18.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM13.5 6.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM21.5 15.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
          ),
        text: labels.shapePoints,
        disabled: () => editor.points?.enterShows !== "points",
        pressed: () => !!editor.points?.on,
        hidden: () =>
          !editor.points ||
          !!morphFormsOf(drawing) ||
          drawing.selection.shapes.every(({ text, image }) => text || image),
        click: (button) => {
          focusAlsoInSafari(button);
          if (!editor.points?.leave()) editor.points?.enter();
        },
      },
      // The dot of the form is at the start or at the end of the arrow
      formSpec(
        "before",
        labels.morphBefore,
        "M9 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM12 12h9M17.5 8.5 21 12l-3.5 3.5",
      ),
      formSpec(
        "after",
        labels.morphAfter,
        "M21 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM3 12h9M8.5 8.5 12 12l-3.5 3.5",
      ),
      {
        name: labels.editText,
        icon: () => createSvgIcon("M4 7V4h16v3M12 4v16M8.5 20h7"),
        text: labels.editText,
        disabled: () => editor.points?.enterShows !== "words",
        hidden: () => !editor.points || textsIfOnlyTextsAreSelected(editor).length === 0,
        click: (button) => {
          const keepWhatWasTyped = () => focusAlsoInSafari(button);
          keepWhatWasTyped();
          if (!editor.points?.enter()) focusOnce(canvas);
        },
      },
      ...(convert
        ? [
            {
              name: labels.convertToShapes,
              icon: () => createSvgIcon("M4 4h9v9H4zM17 11a5 5 0 1 1-6 6M17 3v5M14.5 5.5h5"),
              caption: labels.convertToShapesCaption,
              disabled: () => drawing.selection.shapes.length !== 1,
              hidden: () => {
                const { shapes } = drawing.selection;
                return shapes.length === 0 || !shapes.every(({ image }) => image);
              },
              click: convert.open,
            },
          ]
        : []),
      textSizeSpec,
      ...(openEffects
        ? [
            {
              name: labels.effects,
              icon: () =>
                createSvgIcon(
                  "M10 4l1.8 5.2L17 11l-5.2 1.8L10 18l-1.8-5.2L3 11l5.2-1.8zM18 14v6M15 17h6M18 3v4M16 5h4",
                ),
              text: labels.effects,
              disabled: () => false,
              click: (button: HTMLButtonElement) => {
                focusAlsoInSafari(button);
                openEffects(button);
              },
            },
          ]
        : []),
      ...(openMotion
        ? [
            {
              name: labels.motion,
              icon: () =>
                createSvgIcon("M21 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0zM3 7h6M2 12h5M3 17h6"),
              text: labels.motion,
              disabled: () => !motionTargetOf(drawing) && !morphPairOf(drawing),
              click: (button: HTMLButtonElement) => {
                focusAlsoInSafari(button);
                openMotion(button);
              },
            },
          ]
        : []),
      alignSpec,
      {
        ...groupFaces.group,
        currentFace: () => {
          return groupFaces[groupActionOf(drawing) ?? "group"];
        },
        disabled: () => !groupActionOf(drawing),
        click: () => {
          const action = groupActionOf(drawing);
          if (action) drawing[action](drawing.selection.ids);
        },
      },
      duplicateSpec,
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
      {
        name: labels.addToSelection,
        icon: () => createSvgIcon("M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 8v8M8 12h8"),
        text: labels.addToSelection,
        disabled: () => false,
        pressed: () => !!editor.adding,
        hidden: () => editor.adding === undefined,
        click: () => editor.setAdding(!editor.adding),
      },
    ],
  });
  const { element } = part;
  // What is done to the whole selection (duplicate, delete) starts after a line: before it is what
  // opens something about the selection
  part.buttonOf(duplicateSpec)?.setAttribute("data-p2d-acts", "");

  const dot = el("span", "p2d-paint-dot");
  const colorButton = colors && element.querySelector("button");
  if (colorButton) {
    colorButton.prepend(dot);
    if (!openStyle) {
      colorButton.setAttribute("aria-haspopup", "dialog");
      colors.paint.addTrigger(colorButton);
    }
  }

  const sizeButton = part.buttonOf(textSizeSpec);
  const size = sizeButton && mountSelectionSize(stage, sizeButton, editor, canvas, () => place());

  const alignButton = part.buttonOf(alignSpec);
  const align =
    alignButton && mountSelectionAlign(stage, alignButton, editor, canvas, () => place());

  const wouldMoveTheOpenPanel = () =>
    !!size?.isOpen || !!align?.isOpen || colorButton?.getAttribute("aria-expanded") === "true";

  const shapesOnTheCanvas = selectionOnCanvas(drawing, canvas);
  const roomForTheBar = (): Edges => {
    const at = stage.getBoundingClientRect();
    const room = options.uncoveredCanvas();
    let right = Math.min(room.right, at.width - BESIDE_A_BAR_CSS_PX);
    let bottom = Math.min(room.bottom, at.height - BESIDE_A_BAR_CSS_PX);
    for (const scroll of stage.querySelectorAll<HTMLElement>(".p2d-scroll:not([hidden])")) {
      const { left, top } = scroll.getBoundingClientRect();
      const beside = BESIDE_A_SCROLL_BAR_AND_A_FINGER_CSS_PX;
      if (scroll.dataset.axis === "y") right = Math.min(right, left - at.left - beside);
      else bottom = Math.min(bottom, top - at.top - beside);
    }
    return {
      left: Math.max(room.left, BESIDE_A_BAR_CSS_PX),
      top: Math.max(room.top, BESIDE_A_BAR_CSS_PX),
      right,
      bottom,
    };
  };
  // The width at which the rows of a bar that needs several have the same number of buttons, or
  // one less in the last: not six buttons and one alone under them
  const evenRows = (across: number): number => {
    const whole = element.offsetWidth;
    if (whole + LOST_BY_ROUNDING_CSS_PX <= across) return across;
    const buttons = [...element.children].filter(
      (button): button is HTMLElement => button instanceof HTMLElement && !button.hidden,
    );
    const widest = Math.max(...buttons.map((button) => button.offsetWidth));
    const around = whole - buttons.reduce((sum, button) => sum + button.offsetWidth, 0);
    const fitInARow = Math.max(1, Math.floor((across - around) / widest));
    const rows = Math.ceil(buttons.length / fitInARow);
    return Math.min(across, Math.ceil(buttons.length / rows) * widest + around);
  };
  // A press keeps what was typed, which changes the box of the text: a bar that moved then
  // would not be under the pointer any more, and the click would be lost.
  let pressedOnTheBar: number | undefined;
  const place = () => {
    if (element.hidden || pressedOnTheBar !== undefined) return;
    const room = roomForTheBar();
    const across = room.right - room.left;
    element.style.maxWidth = "";
    delete element.dataset.p2dNarrow;
    for (const narrower of ["captions-below", "icons"]) {
      if (element.offsetWidth + LOST_BY_ROUNDING_CSS_PX <= across) break;
      element.dataset.p2dNarrow = narrower;
    }
    element.style.maxWidth = `${evenRows(across)}px`;
    const shapes = shapesOnTheCanvas();
    const bar = { width: element.offsetWidth, height: element.offsetHeight };
    let { left, top } = placeBar(shapes, bar, room, shapes?.handle);
    const said = notice?.getBoundingClientRect();
    if (said && said.height > 0) {
      const from = stage.getBoundingClientRect();
      const isOverTheNotice =
        left < said.right - from.left &&
        left + bar.width > said.left - from.left &&
        top + bar.height > said.top - from.top &&
        top < said.bottom - from.top;
      if (isOverTheNotice) {
        const bottom = said.top - from.top - BESIDE_A_BAR_CSS_PX;
        ({ left, top } = placeBar(shapes, bar, { ...room, bottom }, shapes?.handle));
      }
    }
    // Not `translate`: Firefox puts the panel of the colors where its button is without it.
    element.style.left = `${Math.round(left)}px`;
    element.style.top = `${Math.round(top)}px`;
    const awayFromTheShapes = shapes && top > shapes.top ? "below" : "above";
    size?.openTowards(awayFromTheShapes);
    align?.openTowards(awayFromTheShapes);
  };

  const pressing = new Set<number>();
  const sync = () => {
    const shows =
      drawing.selection.ids.length > 0 &&
      !!findTool(editor.tools, editor.tool)?.selects &&
      !convert?.isOpen &&
      !options.settingsAreOpen();
    const hadFocus = element.contains(activeElementOf(element));
    const wasHidden = element.hidden;
    element.hidden = !shows || pressing.size > 0;
    setSwatch(dot, "--p2d-swatch", shownColor().color);
    if (element.hidden) {
      if (hadFocus && pressing.size === 0) focusOnce(canvas);
    } else if (wasHidden || !wouldMoveTheOpenPanel()) place();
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
  element.addEventListener(
    "pointerdown",
    (event) => {
      pressedOnTheBar = event.pointerId;
    },
    { signal },
  );
  for (const type of ["pointerup", "pointercancel"] as const) {
    window.addEventListener(
      type,
      (event) => {
        if (event.pointerId === pressedOnTheBar) {
          // The click comes after pointerup
          setTimeout(() => {
            pressedOnTheBar = undefined;
            place();
          });
        }
        if (!pressing.delete(event.pointerId) || pressing.size > 0) return;
        sync();
      },
      { signal },
    );
  }
  const stop = editor.watch(sync);
  colors?.paint.panel.addEventListener("toggle", place, { signal });
  return {
    element,
    place,
    sync,
    destroy() {
      events.abort();
      stop();
      size?.destroy();
      align?.destroy();
      part.destroy();
    },
  };
}
