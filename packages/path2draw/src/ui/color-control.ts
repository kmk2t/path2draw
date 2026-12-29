import {
  type ColorFormat,
  formatColor,
  hslToRgb,
  parseColor,
  type RgbaColor,
  rgbToHsl,
  toCssColor,
  toHex,
} from "./color.ts";
import type { Editor } from "./editor.ts";
import type { Labels } from "./labels.ts";
import { activeElementOf } from "./popup.ts";

export interface ColorControlOptions {
  readonly id: string;
  readonly label: string;
  readonly labels: Labels;
  readonly mode: "compact" | "field";
  readonly onInput?: (color: string) => void;
  readonly onCommit: (color: string) => void;
  readonly onClear?: () => void;
  readonly editor?: Editor;
  readonly advanced?: boolean;
}

export interface ColorControl {
  readonly element: HTMLElement;
  sync(
    value: string | undefined,
    fallback: string,
    disabled: boolean,
    detailsColor?: string,
    valueIsOfOnlySomeShapes?: boolean,
  ): void;
  setError(message: string | null): void;
  destroy(): void;
}

export const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
};

export function errorLine(input: HTMLElement, id: string) {
  const line = el("p", "p2d-inspector-error");
  line.id = id;
  line.setAttribute("aria-live", "polite");
  const say = (message: string | null) => {
    line.textContent = message;
    for (const [name, value] of [
      ["aria-invalid", "true"],
      ["aria-describedby", id],
    ] as const) {
      if (message === null) input.removeAttribute(name);
      else input.setAttribute(name, value);
    }
  };
  return { line, say };
}

const RANGES: Record<Exclude<ColorFormat, "hex">, readonly [string, number][]> = {
  rgb: [
    ["R", 255],
    ["G", 255],
    ["B", 255],
  ],
  hsl: [
    ["H", 360],
    ["S", 100],
    ["L", 100],
  ],
};

interface Details {
  readonly element: HTMLDetailsElement;
  color(): RgbaColor;
  /** `none`: there is no color to show, and `css` is only where the sliders start. */
  sync(css: string, disabled: boolean, none?: boolean): void;
  destroy(): void;
}

function createDetails(options: ColorControlOptions): Details {
  const { labels, editor } = options;
  const element = el("details", "p2d-color-more");
  const summary = el("summary");
  const preview = el("span", "p2d-color-preview");
  preview.setAttribute("aria-hidden", "true");
  // The line reads as "Custom" with the color and its code: what the line opens is this color in full
  const code = el("span", "p2d-color-code");
  summary.append(preview, el("span", "p2d-color-name", labels.colorDetails), code);

  const slider = el("input", "p2d-color-alpha");
  slider.type = "range";
  slider.min = "0";
  slider.max = "100";
  slider.step = "1";
  slider.setAttribute("aria-label", labels.colorAlpha);
  const output = el("output", "p2d-inspector-value");
  // The name is for the eye: the slider itself tells it to a screen reader
  const alphaName = el("span", "p2d-color-alpha-name", labels.colorAlpha);
  alphaName.setAttribute("aria-hidden", "true");
  const alphaRow = el("div", "p2d-color-row p2d-color-slider");
  alphaRow.append(alphaName, slider, output);

  const format = el("select");
  format.setAttribute("aria-label", labels.colorFormat);
  for (const name of ["hex", "rgb", "hsl"] as const) {
    const option = el("option");
    option.value = name;
    option.textContent = name.toUpperCase();
    format.append(option);
  }

  const field = (input: HTMLInputElement) => {
    const name = el("span");
    const label = el("label", "p2d-color-channel");
    label.append(name, input);
    return { label, name, input };
  };
  const hexInput = el("input");
  hexInput.type = "text";
  hexInput.spellcheck = false;
  hexInput.setAttribute("autocapitalize", "off");
  const hex = field(hexInput);
  hex.name.textContent = "HEX";
  hex.name.className = "p2d-visually-hidden";
  const channels = [0, 1, 2].map(() => {
    const input = el("input");
    input.type = "number";
    input.step = "1";
    input.min = "0";
    return field(input);
  });
  const { line, say } = errorLine(hexInput, `${options.id}-hex-error`);

  const valueRow = el("div", "p2d-color-row p2d-color-values");
  valueRow.append(format, hex.label, ...channels.map((c) => c.label));
  const recent = el("div", "p2d-color-recent");
  recent.setAttribute("role", "group");
  recent.setAttribute("aria-label", labels.recentColors);
  recent.hidden = true;
  const body = el("div", "p2d-color-body");
  body.append(alphaRow, valueRow, line, recent);
  element.append(summary, body);

  let rgba: RgbaColor = { r: 0, g: 0, b: 0, a: 1 };
  let hsl = rgbToHsl(rgba);
  let kind: ColorFormat = "hex";
  let off = false;
  let none = false;
  let listed = "";

  const paint = (skip?: Element | null) => {
    const set = (input: HTMLInputElement, value: string) => {
      if (input !== skip) input.value = value;
    };
    const percent = Math.round(rgba.a * 100);
    set(slider, String(percent));
    output.textContent = `${percent}%`;
    slider.setAttribute("aria-valuetext", `${percent}%`);
    set(hexInput, formatColor(rgba, "hex"));
    const values = kind === "hsl" ? [hsl.h, hsl.s, hsl.l] : [rgba.r, rgba.g, rgba.b];
    channels.forEach(({ input }, i) => {
      set(input, String(Math.round(values[i] ?? 0)));
    });
    preview.style.setProperty("--p2d-swatch", toCssColor(rgba));
    code.textContent = none ? "" : formatColor(rgba, "hex");
  };
  const arrange = () => {
    format.value = kind;
    hex.label.hidden = kind !== "hex";
    const ranges = kind === "hex" ? [] : RANGES[kind];
    channels.forEach(({ label, name, input }, i) => {
      const range = ranges[i];
      label.hidden = !range;
      if (range) {
        name.textContent = range[0];
        input.max = String(range[1]);
      }
    });
    paint();
  };

  const read = (target: EventTarget | null): boolean => {
    if (target === slider) {
      rgba = { ...rgba, a: Number(slider.value) / 100 };
      return true;
    }
    if (target === hexInput) {
      const parsed = parseColor(hexInput.value);
      if (!parsed) return false;
      rgba = parsed;
      hsl = rgbToHsl(rgba);
      return true;
    }
    const ranges = kind === "hex" ? [] : RANGES[kind];
    const numbers = channels.map(({ input }) => (input.value.trim() ? Number(input.value) : NaN));
    if (!ranges.length || !numbers.every(Number.isFinite)) return false;
    const [a = 0, b = 0, c = 0] = numbers.map((n, i) =>
      Math.min(ranges[i]?.[1] ?? 0, Math.max(0, n)),
    );
    if (kind === "hsl") {
      hsl = { h: a, s: b, l: c, a: rgba.a };
      rgba = hslToRgb(hsl);
    } else {
      rgba = { r: Math.round(a), g: Math.round(b), b: Math.round(c), a: rgba.a };
      hsl = rgbToHsl(rgba);
    }
    return true;
  };

  element.addEventListener("input", ({ target }) => {
    if (target === hexInput || target === format || !read(target)) return;
    paint(target as Element);
    options.onInput?.(toCssColor(rgba));
  });
  element.addEventListener("change", ({ target }) => {
    if (target === format) {
      kind = format.value as ColorFormat;
      arrange();
      return;
    }
    say(null);
    if (read(target)) {
      paint();
      options.onCommit(toCssColor(rgba));
    } else if (target === hexInput) say(labels.notAColor);
    else paint();
  });
  recent.addEventListener("click", ({ target }) => {
    const color = target instanceof Element ? target.closest("button")?.dataset.color : undefined;
    if (color && !off) options.onCommit(color);
  });

  const renderRecent = () => {
    const colors = editor?.recentColors ?? [];
    recent.hidden = colors.length === 0;
    if (colors.join("|") === listed) return;
    listed = colors.join("|");
    recent.replaceChildren(
      ...colors.map((color) => {
        const chip = el("button", "p2d-color-chip");
        chip.type = "button";
        chip.dataset.color = color;
        chip.title = color;
        chip.setAttribute("aria-label", color);
        chip.disabled = off;
        chip.style.setProperty("--p2d-swatch", color);
        return chip;
      }),
    );
  };
  editor?.addEventListener("change", renderRecent);
  arrange();

  return {
    element,
    color: () => rgba,
    sync(css, disabled, empty = false) {
      none = empty;
      if (none) preview.dataset.empty = "true";
      else delete preview.dataset.empty;
      const parsed = parseColor(css);
      if (parsed) {
        const kept = hslToRgb({ ...hsl, a: parsed.a });
        rgba = parsed;
        if (kept.r !== parsed.r || kept.g !== parsed.g || kept.b !== parsed.b) {
          hsl = rgbToHsl(parsed);
        }
      }
      const active = activeElementOf(element);
      paint(active && element.contains(active) ? active : null);
      off = disabled;
      for (const control of element.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
        "input, select, button",
      )) {
        control.disabled = disabled;
      }
      renderRecent();
    },
    destroy() {
      editor?.removeEventListener("change", renderRecent);
      element.remove();
    },
  };
}

const withAlpha = (css: string, a: number): string => {
  const parsed = parseColor(css);
  return parsed ? toCssColor({ ...parsed, a }) : css;
};

function createField(options: ColorControlOptions): ColorControl {
  const { labels } = options;
  const element = el("div", "p2d-color-field");

  const swatch = el("input", "p2d-custom");
  swatch.type = "color";
  swatch.id = options.id;
  swatch.title = labels.colors;
  swatch.setAttribute("aria-label", labels.colors);

  const text = el("input");
  text.spellcheck = false;
  text.setAttribute("autocapitalize", "off");
  text.setAttribute("aria-label", options.label);

  const { line, say: setError } = errorLine(text, `${options.id}-error`);
  const more = options.advanced === false ? undefined : createDetails(options);
  element.append(swatch, text, line);
  if (more) element.append(more.element);

  let shown = "";
  let enterGivesShownToAll: boolean | undefined;
  const commit = () => {
    const value = text.value.trim();
    setError(null);
    if (value === shown && !enterGivesShownToAll) return;
    if (!value) {
      if (options.onClear) options.onClear();
      else text.value = shown;
    } else if (CSS.supports("color", value)) options.onCommit(value);
    else setError(labels.notAColor);
  };
  text.onchange = commit;
  text.onkeydown = (event) => {
    if (event.isComposing) return;
    if (event.key === "Enter") commit();
    else if (event.key === "Escape" && text.value !== shown) {
      event.preventDefault();
      text.value = shown;
      setError(null);
    }
  };
  const picked = () => withAlpha(swatch.value, more?.color().a ?? 1);
  swatch.oninput = () => options.onInput?.(picked());
  swatch.onchange = () => options.onCommit(picked());

  return {
    element,
    sync(value, fallback, disabled, start, valueIsOfOnlySomeShapes) {
      shown = value ?? "";
      text.value = shown;
      enterGivesShownToAll = valueIsOfOnlySomeShapes;
      const parsed = parseColor(value ?? fallback);
      if (parsed) swatch.value = toHex(parsed);
      swatch.disabled = text.disabled = disabled;
      setError(null);
      // Without a color (a line that is off, say) the dot shows that, not the color to start from
      more?.sync(start ?? value ?? fallback, disabled, start === undefined && value === undefined);
    },
    setError,
    destroy() {
      more?.destroy();
      element.remove();
    },
  };
}

export function createColorControl(options: ColorControlOptions): ColorControl {
  if (options.mode === "field") return createField(options);
  const label = el("label", "p2d-chip");
  label.title = options.label;
  label.htmlFor = options.id;

  const input = el("input", "p2d-radio p2d-custom-color");
  input.type = "color";
  input.id = options.id;
  input.setAttribute("aria-label", options.label);

  const face = el("span", "p2d-chip-face p2d-custom-face");

  label.append(input, face);
  const more = options.advanced === false ? undefined : createDetails(options);
  const element = more ? el("div", "p2d-color-compact") : label;
  if (more) element.append(label, more.element);

  const picked = () => withAlpha(input.value, more?.color().a ?? 1);
  let initialized = false;
  const onInput = () => {
    face.style.setProperty("--p2d-swatch", picked());
    options.onInput?.(picked());
  };
  const onChange = () => {
    options.onCommit(picked());
  };
  input.addEventListener("input", onInput);
  input.addEventListener("change", onChange);

  return {
    element,
    sync(value, fallback, disabled, start) {
      if (!initialized) {
        initialized = true;
        const parsedFallback = parseColor(fallback);
        input.value = parsedFallback ? toHex(parsedFallback) : "#7048e8";
      }
      input.disabled = disabled;
      const current = value !== undefined;
      input.dataset.current = String(current);
      if (current) input.setAttribute("aria-current", "true");
      else input.removeAttribute("aria-current");
      const parsed = value === undefined ? null : parseColor(value);
      if (parsed && activeElementOf(input) !== input) input.value = toHex(parsed);
      face.style.setProperty(
        "--p2d-swatch",
        parsed && activeElementOf(input) !== input ? toCssColor(parsed) : input.value,
      );
      // Without a color (a line that is off, say) the dot shows that, not the color to start from
      more?.sync(start ?? value ?? fallback, disabled, start === undefined && value === undefined);
    },
    setError() {},
    destroy() {
      input.removeEventListener("input", onInput);
      input.removeEventListener("change", onChange);
      more?.destroy();
      element.remove();
    },
  };
}
