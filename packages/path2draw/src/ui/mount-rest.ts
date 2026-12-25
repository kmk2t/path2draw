import type { Drawing } from "../index.ts";
import type { DrawingAppOptions } from "../publicInterface.ts";
import { canvasShift, shiftBesideSheet } from "./beside-sheet.ts";
import type { ClearNotice } from "./clear-notice.ts";
import type { Edges } from "./clear-room.ts";
import { type ConvertOnPress, convertOnPress } from "./convert-on-press.ts";
import { completeEditor } from "./editor.ts";
import { el } from "./el.ts";
import type { ExportButton, Output } from "./export.ts";
import { connectExport } from "./export-files.ts";
import { fadeUnderAPress } from "./fade-under-a-press.ts";
import { firstEn } from "./first-labels.ts";
import { fitAll } from "./fit-all.ts";
import type { Floating } from "./floating.ts";
import { injectStyle } from "./inject-style.ts";
import { insertImages } from "./insert-files.ts";
import type { InsertImages } from "./insert-image.ts";
import type { SettingsTab } from "./inspector.ts";
import { mountLayers } from "./layers.ts";
import { isLowAndWide, type LaidOut } from "./layout.ts";
import type { PaintButton } from "./paint.ts";
import { mountPaintPanel } from "./paint-panel.ts";
import { mountPalette, type Palette } from "./palette.ts";
import type { Playback } from "./playback.ts";
import { hidePopup, isPopupOpen, isShown } from "./popup.ts";
import { mountScrollBar, type ScrollBar } from "./scroll-bar.ts";
import { scrollByKey } from "./scroll-by-keys.ts";
import { mountSelectionBar, type SelectionBar } from "./selection-bar.ts";
import { type SelectionCommands, selectionCommands } from "./selection-commands.ts";
import { selectionOnCanvas } from "./selection-on-canvas.ts";
import type { StartedEditor } from "./started-editor.ts";
import css from "./style-rest.css?inline";
import { sizeTextsWhileTyping } from "./text-size.ts";
import { mountToolMenus } from "./tool-menus.ts";
import type { Part, Toolbar } from "./toolbar.ts";
import { mountWidths } from "./widths.ts";
import type { ZoomButton } from "./zoom-bar.ts";
import { mountZoomPanel } from "./zoom-panel.ts";

/** What {@link mountRest} gets of the app that is on the screen. */
export interface AppOnTheScreen {
  readonly id: string;
  readonly root: HTMLElement;
  readonly layout: LaidOut;
  readonly stage: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  /** The box of the list of shapes, hidden, and the button that opens it */
  readonly side: HTMLElement | undefined;
  readonly toggle: HTMLButtonElement;
  readonly editor: StartedEditor;
  readonly options: DrawingAppOptions;
  readonly keys: HTMLElement | Window | null;
  readonly floating: Floating | undefined;
  readonly notice: ClearNotice | undefined;
  readonly exportButton: ExportButton | undefined;
  readonly outputs: readonly Output[];
  readonly fileName: string;
  /** The picture under the lines. An infinite canvas has none */
  readonly picture: CanvasImageSource | undefined;
  readonly zoomButton: ZoomButton | undefined;
  readonly paintButton: PaintButton | undefined;
  /** The box of the slot, or `undefined` when the app has no such part */
  boxOf(slot: "palette" | "widths"): HTMLElement | undefined;
  readonly playback: Playback | undefined;
  room(): Edges;
  /** The toolbar, added again with `renew`: for a tool named by a word that has just loaded */
  toolbar(renew?: boolean): Toolbar;
}

export interface RestOfTheApp {
  readonly isConverting: boolean;
  readonly commands: SelectionCommands;
  readonly insertImages: InsertImages;
  placeSelectionBar(): void;
  followTheBars(): void;
  keepTheSelectionBesideTheSheet(): void;
  addScrollBars(axes: readonly ("x" | "y")[]): void;
  syncScrollBars(): void;
  scrollByKey(key: string, arrow: readonly [number, number] | undefined, far: boolean): boolean;
  destroy(): void;
}

/** Adds the parts that were not needed to show the app: the colors, the list of shapes with the settings, and the bar of the selection. */
export function mountRest(app: AppOnTheScreen): RestOfTheApp {
  const {
    id,
    root,
    layout,
    stage,
    canvas,
    side,
    toggle,
    options,
    keys,
    floating,
    notice,
    exportButton,
    playback,
    room,
  } = app;
  const editor = completeEditor(app.editor, options);
  const { trace = true } = options;
  const { labels, tools } = editor;
  const isNamedByALoadedWord = (name = "") => !(name in firstEn) && Object.hasOwn(labels, name);
  const renews = tools.some(({ label, group }) => [label, group].some(isNamedByALoadedWord));
  const toolMenus = mountToolMenus(app.toolbar(renews), editor);
  const editorDrawing: Drawing = editor.drawing;
  const parts: Part[] = [];
  const stops: (() => void)[] = [];
  const listen = (target: EventTarget, type: string, listener: (event: Event) => void) => {
    target.addEventListener(type, listener);
    stops.push(() => target.removeEventListener(type, listener));
  };
  injectStyle(root, css);
  stops.push(toolMenus.destroy);
  listen(canvas, "pointerdown", () => {
    // The browser closes a popover only when the pointer is lifted, over what is being drawn
    for (const menu of root.querySelectorAll<HTMLElement>(".p2d-tool-menu")) {
      if (isPopupOpen(menu)) hidePopup(menu);
    }
  });
  if (app.zoomButton) {
    const showAll = () => fitAll(editorDrawing, canvas, room());
    parts.push(mountZoomPanel(app.zoomButton, editor, showAll));
  }
  const paint = app.paintButton && mountPaintPanel(app.paintButton.element, editor);
  if (paint) parts.push(paint);
  const boxOf = (slot: "palette" | "widths") => {
    const box = app.boxOf(slot);
    return box && (paint?.element ?? box);
  };
  if (floating) stops.push(fadeUnderAPress(root, canvas));
  const commands = selectionCommands(editor, canvas);
  if (exportButton) {
    stops.push(
      connectExport(exportButton, editor, {
        outputs: app.outputs,
        fileName: app.fileName,
        animate: options.animate,
        onExport: options.onExport,
        say: (message) => notice?.show(message),
        backgroundImage: app.picture,
      }),
    );
  }

  let selectionBar: SelectionBar | undefined;
  let convert: ConvertOnPress | undefined;
  const isConverting = () => !!convert?.isOpen;
  let closeSheet = () => {};
  let openSection = (_section: "effects" | "motion", _opener: HTMLElement) => {};
  let openSettingsFromTheList = () => {};
  let openStyle = (_opener: HTMLElement) => {};
  let keepTheSelectionBesideTheSheet = () => {};

  stops.push(sizeTextsWhileTyping(stage, canvas, labels, room));
  let palette: Palette | undefined;
  const paletteBox = boxOf("palette");
  if (paletteBox) {
    palette = mountPalette(paletteBox, editor, {
      custom: options.customColor ?? true,
      fill: true,
    });
    parts.push(palette);
  }
  const widthsBox = boxOf("widths");
  if (widthsBox) {
    parts.push(mountWidths(widthsBox, editor, { custom: options.customLineWidth ?? true }));
  }
  const layersPart =
    side &&
    mountLayers(side, editor, {
      onClose: () => closeSheet(),
      onOpenSettings: () => openSettingsFromTheList(),
      inspector: options.inspector,
      customColor: options.customColor,
      playback,
    });
  if (layersPart) parts.push(layersPart);
  const detailsAreThere = !!side && options.inspector !== false;
  if (detailsAreThere) paint?.replacePanelWhileSelected((opener) => openStyle(opener));

  let sheet: "layers" | "settings" | undefined;
  const setInert = () => {
    for (const [part, off] of [
      [layout.frame.querySelector(".p2d-app-top"), !!sheet || isConverting()],
      [layout.frame.querySelector(".p2d-app-controls"), !!sheet],
      [stage, !!sheet],
      [side, isConverting()],
    ] as const) {
      part?.toggleAttribute("inert", off);
    }
  };
  if (tools.some((tool) => tool.selects)) {
    const controls = layout.frame.querySelector<HTMLElement>(".p2d-app-controls");
    if (trace && controls) {
      convert = convertOnPress(controls, editor, {
        trace,
        id,
        root,
        canvas,
        keys: keys ?? root,
        uncoveredCanvas: floating?.room,
        onToggle() {
          setInert();
          selectionBar?.sync();
          floating?.sync();
        },
        onLoadFailed: () => notice?.show(labels.convertNotLoaded),
      });
      stops.push(convert.destroy);
    }
    selectionBar = mountSelectionBar(stage, editor, canvas, {
      duplicate: commands.duplicate,
      uncoveredCanvas: room,
      notice: notice?.element,
      colors: paint && palette && { paint, palette },
      openStyle: detailsAreThere ? (opener) => openStyle(opener) : undefined,
      convert,
      openEffects: detailsAreThere ? (opener) => openSection("effects", opener) : undefined,
      openMotion:
        detailsAreThere && playback ? (opener) => openSection("motion", opener) : undefined,
      settingsAreOpen: () => sheet === "settings",
    });
    parts.push(selectionBar);
  }

  if (side) {
    const canLayOutWide = typeof CSS !== "undefined" && CSS.supports("container-type: inline-size");
    let wide: boolean | undefined;
    const scrim = el("div", "p2d-app-scrim");
    layout.frame.append(scrim);
    const settings = layersPart?.settings;
    const layersTitle = side.querySelector(".p2d-layers-title");
    const setOpen = (open: boolean, tab?: SettingsTab) => {
      side.hidden = !open;
      scrim.hidden = !open;
      sheet = !open || wide ? undefined : tab ? "settings" : "layers";
      toggle.setAttribute("aria-expanded", String(open && sheet !== "settings"));
      const asDialog = {
        role: "dialog",
        "aria-modal": "true",
        "aria-labelledby": (sheet === "settings" ? settings?.title : layersTitle)?.id ?? "",
      };
      for (const [name, value] of Object.entries(asDialog)) {
        if (sheet) side.setAttribute(name, value);
        else side.removeAttribute(name);
      }
      if (sheet) root.dataset.p2dSheet = sheet;
      else delete root.dataset.p2dSheet;
      settings?.show(sheet === "settings" ? tab : undefined);
      setInert();
      floating?.sync();
    };
    const syncWhatTheSettingsHide = () => {
      selectionBar?.sync();
      keepTheSelectionBesideTheSheet();
    };
    const shapesOnTheCanvas = selectionOnCanvas(editorDrawing, canvas);
    const shift = canvasShift(canvas);
    keepTheSelectionBesideTheSheet = () => {
      const shapes =
        sheet === "settings" && !playback?.previewing ? shapesOnTheCanvas() : undefined;
      if (!shapes) {
        shift.to(undefined);
        return;
      }
      const at = stage.getBoundingClientRect();
      const covering = side.getBoundingClientRect();
      shift.to(
        shiftBesideSheet(
          shapes,
          room(),
          at,
          isLowAndWide(root)
            ? { side: "right", edge: covering.left - at.left }
            : { side: "bottom", edge: covering.top - at.top },
        ),
      );
    };
    stops.push(() => shift.to(undefined));
    stops.push(editorDrawing.onChange(() => keepTheSelectionBesideTheSheet()));
    const closeButton = () => side.querySelector<HTMLElement>(".p2d-layers-close");
    let cameFrom: { readonly button: HTMLElement; readonly wasOpen: boolean } | undefined;
    closeSheet = () => {
      const { button, wasOpen } = cameFrom ?? { button: toggle, wasOpen: false };
      cameFrom = undefined;
      if (!wasOpen) setOpen(false);
      syncWhatTheSettingsHide();
      (isShown(button) ? button : toggle).focus();
    };
    const openFrom = (button: HTMLElement) => {
      cameFrom = { button, wasOpen: !side.hidden };
      if (side.hidden) setOpen(true);
    };
    const openSettings = (tab: SettingsTab, button: HTMLElement) => {
      cameFrom = { button, wasOpen: false };
      setOpen(true, tab);
      settings?.focusFirstField();
      syncWhatTheSettingsHide();
    };
    openSettingsFromTheList = () => {
      cameFrom = undefined;
      setOpen(true, "style");
      settings?.focusTab();
      syncWhatTheSettingsHide();
    };
    openStyle = (button) => {
      if (wide) openFrom(button);
      else {
        cameFrom = { button, wasOpen: false };
        setOpen(true, "style");
      }
      if (!settings?.focusColor()) settings?.focusFirstField();
      syncWhatTheSettingsHide();
    };
    openSection = (name, button) => {
      if (!wide) {
        openSettings(name, button);
        return;
      }
      openFrom(button);
      const section = side.querySelector<HTMLDetailsElement>(`[data-section="${name}"]`);
      if (!section) return;
      section.open = true;
      section.querySelector<HTMLElement>("input, select")?.focus({ preventScroll: true });
      // Not scrollIntoView(): it scrolls the page around the app too.
      for (const [selector, pinned] of [
        [".p2d-inspector", "legend"],
        [".p2d-layers", ".p2d-layers-head"],
      ] as const) {
        const scroller = side.querySelector(selector);
        const pinnedHeader = scroller?.querySelector<HTMLElement>(pinned);
        if (!scroller || !pinnedHeader) continue;
        scroller.scrollTop +=
          section.getBoundingClientRect().top -
          scroller.getBoundingClientRect().top -
          pinnedHeader.offsetHeight;
      }
    };
    listen(side, "focusout", (event) => {
      const to = event instanceof FocusEvent && event.relatedTarget;
      // Safari gives the focus of a pressed button to the app around the list
      if (to instanceof Node && !side.contains(to) && !to.contains(side)) cameFrom = undefined;
    });
    const followWidth = () => {
      const now =
        canLayOutWide && root.clientWidth >= layout.layersBesideFrom && !isLowAndWide(root);
      if (now === wide) return;
      wide = now;
      setOpen(now && !side.hidden);
      syncWhatTheSettingsHide();
    };
    followWidth();
    const observer = new ResizeObserver(() => {
      followWidth();
      keepTheSelectionBesideTheSheet();
    });
    observer.observe(root);
    observer.observe(side);
    stops.push(() => observer.disconnect());
    listen(toggle, "click", () => {
      cameFrom = undefined;
      setOpen(toggle.getAttribute("aria-expanded") !== "true");
      syncWhatTheSettingsHide();
      if (!wide && !side.hidden) closeButton()?.focus();
    });
    listen(side, "keydown", (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.key !== "Tab" || wide || side.hidden) return;
      const stops = [
        ...side.querySelectorAll<HTMLElement>(
          "button, input, textarea, select, summary, [tabindex]",
        ),
      ].filter(
        (el) => el.tabIndex >= 0 && !el.matches(":disabled") && el.checkVisibility?.() !== false,
      );
      const [first, last] = [stops[0], stops.at(-1)];
      if (event.target !== (event.shiftKey ? first : last)) return;
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    });
    scrim.onclick = closeSheet;
    listen(root, "keydown", (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.key !== "Escape" || event.defaultPrevented || side.hidden) return;
      if (wide && !cameFrom) return;
      const inside =
        event.target instanceof Node && (side.contains(event.target) || event.target === toggle);
      if (!inside) return;
      event.preventDefault();
      closeSheet();
    });
  }

  if (playback) {
    const CLICK_AFTER_PRESS_MS = 500;
    const endThePreviewAndKeepThePressFromTheUnseenSheet = (event: Event) => {
      if (!playback.previewing) return;
      playback.stop();
      if (!sheet) return;
      event.preventDefault();
      event.stopPropagation();
      const swallow = (click: Event) => {
        click.preventDefault();
        click.stopPropagation();
      };
      root.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(
        () => root.removeEventListener("click", swallow, { capture: true }),
        CLICK_AFTER_PRESS_MS,
      );
    };
    root.addEventListener("pointerdown", endThePreviewAndKeepThePressFromTheUnseenSheet, {
      capture: true,
    });
    stops.push(() =>
      root.removeEventListener("pointerdown", endThePreviewAndKeepThePressFromTheUnseenSheet, {
        capture: true,
      }),
    );
  }

  const scrollBars: ScrollBar[] = [];
  return {
    get isConverting() {
      return isConverting();
    },
    commands,
    insertImages: (pictures, signal) =>
      void insertImages(editor, pictures, () => notice?.show(labels.imageFailed), signal),
    placeSelectionBar: () => selectionBar?.place(),
    followTheBars() {
      selectionBar?.place();
      convert?.bringImageIntoView();
    },
    keepTheSelectionBesideTheSheet: () => keepTheSelectionBesideTheSheet(),
    addScrollBars(axes) {
      for (const axis of axes) {
        scrollBars.push(mountScrollBar(stage, canvas, editor, axis, axis === "y" ? keys : null));
      }
      parts.push(...scrollBars);
    },
    scrollByKey(key, arrow, far) {
      const { top, bottom } = room();
      return scrollByKey(editorDrawing, canvas, bottom - top, key, arrow, far);
    },
    syncScrollBars() {
      for (const bar of scrollBars) bar.sync();
    },
    destroy() {
      for (const stop of stops.splice(0).reverse()) stop();
      for (const part of parts.splice(0).reverse()) part.destroy();
    },
  };
}
