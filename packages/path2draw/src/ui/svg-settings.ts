import type { Drawing } from "../index.ts";
import { type Theme, themeOf, toolEnvOf } from "../pointer/internals.ts";
import type { DrawingAppOptions, Labels, ToAnimatedSVGOptions } from "../publicInterface.ts";
import { el } from "./color-control.ts";
import { drawingSvg, movesIn } from "./playback.ts";
import { segments } from "./segments.ts";

type Motion = "none" | "as-set" | "again";

interface Choices {
  motion: Motion;
  theme: Theme | "auto" | undefined;
  background: boolean;
}

export interface SvgSettings {
  readonly element: HTMLElement;
  /** The SVG with what is chosen */
  svg(): string;
  /** Shows the drawing as it is now, and gives the focus to the first choice */
  open(): void;
  /** The drawing changed while the panel is open */
  refresh(): void;
  /** Takes the moving preview away */
  close(): void;
  disable(disabled: boolean): void;
}

let panels = 0;

/**
 * What the SVG file is to be: with or without its motions, for a light or a dark page or both, and
 * with or without the background, over a preview of that very file. As it comes, the file is the
 * drawing as it is. The choices stay until the app is taken away.
 */
export function createSvgSettings(
  drawing: Drawing,
  labels: Labels,
  animate: DrawingAppOptions["animate"],
  save: () => void,
): SvgSettings {
  const id = `p2d-svg-${++panels}`;
  const chosen: Choices = { motion: "as-set", theme: undefined, background: true };
  const backgroundNow = () => toolEnvOf(drawing)?.store.getScene().background;
  const svg = (): string => {
    const options: ToAnimatedSVGOptions = {
      precision: 2,
      theme: chosen.theme,
      background: chosen.background,
    };
    if (chosen.motion === "none") return drawing.toSVG(options);
    return drawingSvg(drawing, animate, { ...options, loop: chosen.motion === "again" });
  };

  const element = el("div", "p2d-svg-panel");
  element.setAttribute("role", "dialog");
  element.setAttribute("aria-labelledby", `${id}-title`);
  const title = el("strong", "", labels.svgSettings);
  title.id = `${id}-title`;
  const preview = el("img", "p2d-svg-preview");
  preview.alt = "";

  let address = "";
  let isOff = false;
  const close = () => {
    preview.removeAttribute("src");
    URL.revokeObjectURL(address);
  };
  const refresh = () => {
    close();
    address = URL.createObjectURL(new Blob([svg()], { type: "image/svg+xml" }));
    preview.src = address;
    const theme = chosen.theme ?? themeOf(backgroundNow());
    preview.dataset.p2dTheme = theme;
    motion.show(chosen.motion, isOff);
    motion.element.hidden = !movesIn(drawing, animate);
    colors.show(theme, isOff);
    background.show(chosen.background ? "on" : "off", isOff);
    background.element.hidden = backgroundNow() === undefined;
  };
  const motion = segments<Motion>(
    `${id}-motion`,
    labels.motion,
    [
      ["none", labels.svgMotionNone],
      ["as-set", labels.svgMotionAsSet],
      ["again", labels.svgMotionAgain],
    ],
    (value) => {
      chosen.motion = value;
      refresh();
    },
  );
  const colors = segments<Theme | "auto">(
    `${id}-theme`,
    labels.svgTheme,
    [
      ["light", labels.svgThemeLight],
      ["dark", labels.svgThemeDark],
      ["auto", labels.svgThemeAuto],
    ],
    (value) => {
      chosen.theme = value;
      refresh();
    },
  );
  const background = segments<"on" | "off">(
    `${id}-background`,
    labels.svgBackground,
    [
      ["on", labels.svgBackgroundOn],
      ["off", labels.svgBackgroundOff],
    ],
    (value) => {
      chosen.background = value === "on";
      refresh();
    },
  );
  const button = el("button", "p2d-button p2d-svg-save", labels.download);
  button.type = "button";
  button.addEventListener("click", save);
  element.append(title, preview, motion.element, colors.element, background.element, button);

  return {
    element,
    svg,
    refresh,
    close,
    open() {
      refresh();
      [...element.querySelectorAll<HTMLInputElement>("input:checked")]
        .find((radio) => radio.getClientRects().length)
        ?.focus();
    },
    disable(disabled) {
      isOff = disabled;
      for (const control of element.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
        "input, button",
      )) {
        control.disabled = disabled;
      }
    },
  };
}
