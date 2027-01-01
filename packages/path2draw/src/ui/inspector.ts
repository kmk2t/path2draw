import {
  isValidationError,
  type PathStyle,
  type ShapeData,
  type ShapeFilter,
  type ShapeImage,
  type ShapeMotion,
  type ShapeText,
} from "../index.ts";
import { textBox } from "../pointer/internals.ts";
import { createColorControl, el, errorLine } from "./color-control.ts";
import { drawnPathData, reshaped, scaledByTransform, type Upright, uprightOf } from "./drawn.ts";
import type { Editor } from "./editor.ts";
import { focusAlsoInSafari } from "./focus.ts";
import { filterTargetOf, groupActionOf, motionTargetOf } from "./groups.ts";
import type { Labels } from "./labels.ts";
import {
  canMorph,
  hasPathMorph,
  morphPairOf,
  morphSelected,
  NEW_MORPH,
  replacePathMorph,
  splitMorph,
} from "./morph.ts";
import { createPalette } from "./palette.ts";
import {
  buildBoxPath,
  type Cmd,
  canToggleClosed,
  detectBoxShape,
  moveAnchor,
  moveControl,
  parsePath,
  scalePath,
  serializePath,
  toggleClosedPath,
} from "./path-geometry.ts";
import type { Playback } from "./playback.ts";
import { type SegChoice, segments } from "./segments.ts";
import { createSvgIcon, type SvgChild } from "./svg.ts";
import { canEditPoints } from "./tools.ts";
import { mountWidths } from "./widths.ts";

interface Shape {
  readonly data: ShapeData;
  readonly style: PathStyle;
  readonly d: string | undefined;
  readonly transform: DOMMatrix;
  readonly bounds: DOMRectReadOnly | null;
}

export const SETTINGS_TABS = ["style", "effects", "motion", "filter", "position"] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

interface Section {
  readonly element: HTMLElement;
  /** The section is there when it fits one of the selected shapes, however many they are */
  fits?(shape: ShapeData): boolean;
  /** `alone` is the shape while one alone is selected. What only works for one is off without it */
  fill?(shapes: readonly ShapeData[], alone: Shape | null): void;
  reset?(): void;
  stop?(): void;
}

interface Env {
  readonly editor: Editor;
  readonly id: string;
  readonly advancedColor: boolean;
  /** The shape while one shape alone is selected */
  shape(): Shape | null;
  /** Writes the style to every selected shape, or the style that `style` makes for each, in one update */
  restyle(style: PathStyle | ((shape: ShapeData) => PathStyle)): void;
  /** Gives the shape new path data in the form the canvas shows it (see `reshaped`) */
  reshape(shape: Shape, d: string): void;
}

export interface Inspector {
  readonly element: HTMLElement;
  readonly title: HTMLElement;
  tabs(): readonly SettingsTab[];
  showOnly(tab: SettingsTab | undefined): void;
  update(name: string): void;
  focusColor(): boolean;
  destroy(): void;
}

const CHECK_AFTER = 150;
let inspectors = 0;

const rowOf = (className: string, children: HTMLElement[]) => {
  const div = el("div", className);
  div.append(...children);
  return div;
};
const row = (...children: HTMLElement[]) => rowOf("p2d-inspector-row", children);
const labelFor = (text: string, id: string) => {
  const label = el("label", "", text);
  label.htmlFor = id;
  return label;
};
/**
 * A part of the details that is always open: its name is its first child, in the look of the
 * summary of a folded part, and a line sets it off from the part above
 */
const part = (...children: HTMLElement[]) =>
  rowOf("p2d-inspector-row p2d-inspector-part", children);
const partName = (text: string) => {
  const name = el("span", "", text);
  name.setAttribute("aria-hidden", "true");
  return name;
};
const details = (section: string, className = "p2d-inspector-details") => {
  const element = el("details", className);
  element.dataset.section = section;
  return element;
};

function textField<K extends "input" | "textarea">(tag: K, id: string) {
  const field = el(tag);
  field.spellcheck = false;
  field.setAttribute("autocapitalize", "off");
  return { field, ...errorLine(field, id) };
}

type NumberKey = "lineWidth" | "lineDashOffset" | "miterLimit";

const takesColor = ({ image }: ShapeData) => !image;
const takesWidth = ({ image, text }: ShapeData) => !image && !text;

const sharedWidth = (shapes: readonly ShapeData[]) => {
  const [first, ...rest] = shapes.filter(takesWidth).map((shape) => shape.style.lineWidth ?? 1);
  return rest.every((width) => width === first) ? first : undefined;
};

const NUMBERS: Record<NumberKey, { fallback: number; min: string | null }> = {
  lineWidth: { fallback: 1, min: "0" },
  lineDashOffset: { fallback: 0, min: null },
  miterLimit: { fallback: 10, min: "0.1" },
};

function numberSection(
  env: Env,
  key: NumberKey,
  label: string,
  off: (style: PathStyle) => boolean,
  beside?: HTMLElement,
): Section {
  const { fallback, min } = NUMBERS[key];
  const input = el("input");
  input.type = "number";
  if (min !== null) input.min = min;
  input.step = "any";
  input.id = `${env.id}-${key}`;
  const name = labelFor(label, input.id);
  let shown = "";
  const commit = () => {
    const value = Number(input.value);
    if (input.value === shown) return;
    const fits =
      key === "lineDashOffset" ? Math.abs(value) < Infinity : value > 0 && value < Infinity;
    if (input.value.trim() !== "" && fits) {
      if (key === "lineWidth") env.editor.setWidth(value);
      else env.restyle({ [key]: value === fallback ? undefined : value });
    } else input.value = shown;
  };
  input.onchange = commit;
  input.onkeydown = (event) => {
    if (event.key === "Enter") commit();
  };
  const show = (styles: readonly PathStyle[]) => {
    const values = styles.map((style) => Math.round((style[key] ?? fallback) * 100) / 100);
    const shared = values.every((value) => value === values[0]);
    shown = shared ? String(values[0]) : "";
    input.value = shown;
    input.placeholder = shared ? "" : env.editor.labels.mixed;
    input.disabled = styles.every(off);
  };
  return {
    element: beside ? part(name, beside, input) : row(name, input),
    fits: takesWidth,
    fill: (shapes) => show(shapes.filter(takesWidth).map((shape) => shape.style)),
  };
}

function colorsSection(env: Env) {
  const body = el("div", "p2d-inspector-set");
  // The legend of the swatches says "Color" to a screen reader
  const element = part(partName(env.editor.labels.colors), body);
  const palette = createPalette(
    body,
    env.editor,
    { custom: true, fill: true },
    { advanced: env.advancedColor },
  );
  return {
    element,
    retargetToSelection: palette.retargetToSelection,
    fits: takesColor,
    stop: palette.destroy,
  };
}

/** The widths to pick from and the exact width, under one name: both set the width of the line */
function widthSection(env: Env): Section {
  const { editor } = env;
  const presets = el("div", "p2d-inspector-set");
  const selected = () => editor.drawing.selection.shapes;
  const widths = mountWidths(
    presets,
    editor,
    {},
    {
      current: () => sharedWidth(selected()),
      off: () =>
        selected()
          .filter(takesWidth)
          .every((shape) => strokeOff(shape.style)),
    },
  );
  presets.hidden = editor.widths.length === 0;
  const exact = numberSection(env, "lineWidth", editor.labels.width, strokeOff, presets);
  return { ...exact, stop: widths.destroy };
}

const strokeOff = ({ strokeStyle }: PathStyle) => strokeStyle === undefined;

const PRESETS = {
  solid: [],
  dashed: [8, 4],
  dotted: [2, 4],
  dashDot: [10, 4, 2, 4],
} as const;

const same = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((n, i) => n === b[i]);

function dashSection(env: Env): Section {
  const { labels } = env.editor;
  const select = el("select");
  select.id = `${env.id}-dash`;
  const name = labelFor(labels.dash, select.id);
  const choices: [string, string][] = [
    ["solid", labels.dashSolid],
    ["dashed", labels.dashDashed],
    ["dotted", labels.dashDotted],
    ["dashDot", labels.dashDot],
    ["custom", labels.dashCustom],
  ];
  for (const [value, text] of choices) select.append(new Option(text, value));
  const { field: text, line, say } = textField("input", `${env.id}-dash-error`);
  text.setAttribute("aria-label", `${labels.dash}: ${labels.dashCustom}`);

  let current: readonly number[] = [];
  const setDash = (dash: readonly number[]) =>
    env.restyle(
      dash.length ? { lineDash: dash } : { lineDash: undefined, lineDashOffset: undefined },
    );
  const commit = () => {
    const parts = text.value.split(/[\s,]+/).filter(Boolean);
    const dash = parts.map(Number);
    if (!dash.every((n) => n >= 0 && n < Infinity)) return say(labels.invalidDash);
    say(null);
    if (same(dash, current)) text.value = current.join(", ");
    else setDash(dash);
  };
  const revert = () => {
    text.value = current.join(", ");
    say(null);
  };
  select.onchange = () => {
    const preset = PRESETS[select.value as keyof typeof PRESETS];
    if (preset) setDash(preset);
    else text.focus();
  };
  text.onchange = commit;
  text.onkeydown = (event) => {
    if (event.isComposing) return;
    if (event.key === "Enter") commit();
    else if (event.key === "Escape") revert();
    else return;
    event.preventDefault();
  };

  const wrap = el("div");
  wrap.append(row(name, select, text), line);
  return {
    element: wrap,
    fill(shapes) {
      const styles = shapes.map((shape) => shape.style);
      const [first = [], ...rest] = styles.map((style) => style.lineDash ?? []);
      const shared = rest.every((dash) => same(dash, first));
      current = shared ? first : [];
      const preset = Object.entries(PRESETS).find(([, dash]) => same(dash, first));
      select.value = shared ? (preset?.[0] ?? "custom") : "";
      text.placeholder = shared ? "8, 4" : labels.mixed;
      revert();
      select.disabled = text.disabled = styles.every(strokeOff);
    },
  };
}

const capIcon = (cap: string): SvgChild[] => [
  ["path", { d: "M7 12h10", "stroke-width": "7", "stroke-linecap": cap }],
  ["path", { d: "M7 5v14M17 5v14", "stroke-width": "1", opacity: "0.6" }],
];

const joinIcon = (join: string): SvgChild[] => [
  [
    "path",
    {
      d: "M5 20 12 5l7 15",
      "stroke-width": "4.5",
      "stroke-linecap": "butt",
      "stroke-linejoin": join,
    },
  ],
];

const ruleIcon = (rule: string): SvgChild[] => [
  [
    "path",
    { d: "M3 3h18v18H3zM8 8h8v8H8z", fill: "currentColor", "fill-rule": rule, stroke: "none" },
  ],
];

type SegKey = "lineCap" | "lineJoin" | "fillRule";

function segmentSection(
  env: Env,
  key: SegKey,
  label: string,
  choices: readonly SegChoice<string>[],
  off: (style: PathStyle) => boolean,
): Section {
  const [[standard]] = choices as [SegChoice<string>];
  const { element, show } = segments(`${env.id}-${key}`, label, choices, (value) =>
    env.restyle({ [key]: value === standard ? undefined : value } as PathStyle),
  );
  return {
    element,
    fill(shapes) {
      const styles = shapes.map((shape) => shape.style);
      const [first, ...rest] = styles.map((style) => style[key] ?? standard);
      const shared = rest.every((value) => value === first);
      show(shared ? first : undefined, styles.every(off));
    },
  };
}

function styleDetailsSection(envOfAll: Env): Section {
  const { labels } = envOfAll.editor;
  // A text or an image that is selected too has no line
  const env: Env = {
    ...envOfAll,
    restyle: (style) =>
      envOfAll.restyle((shape) => {
        if (!takesWidth(shape)) return {};
        return typeof style === "function" ? style(shape) : style;
      }),
  };
  const element = details("style");
  const body = el("div", "p2d-inspector-body");
  const sections: Section[] = [
    dashSection(env),
    numberSection(
      env,
      "lineDashOffset",
      labels.dashOffset,
      (s) => strokeOff(s) || !s.lineDash?.length,
    ),
    segmentSection(
      env,
      "lineCap",
      labels.lineCap,
      [
        ["butt", labels.capButt, capIcon("butt")],
        ["round", labels.capRound, capIcon("round")],
        ["square", labels.capSquare, capIcon("square")],
      ],
      strokeOff,
    ),
    segmentSection(
      env,
      "lineJoin",
      labels.lineJoin,
      [
        ["miter", labels.joinMiter, joinIcon("miter")],
        ["round", labels.joinRound, joinIcon("round")],
        ["bevel", labels.joinBevel, joinIcon("bevel")],
      ],
      strokeOff,
    ),
    numberSection(
      env,
      "miterLimit",
      labels.miterLimit,
      (s) => strokeOff(s) || (s.lineJoin ?? "miter") !== "miter",
    ),
    segmentSection(
      env,
      "fillRule",
      labels.fillRule,
      [
        ["nonzero", labels.fillNonzero, ruleIcon("nonzero")],
        ["evenodd", labels.fillEvenodd, ruleIcon("evenodd")],
      ],
      ({ fillStyle }) => fillStyle === undefined,
    ),
  ];
  body.append(...sections.map((section) => section.element));
  element.append(el("summary", "", labels.styleDetails), body);
  return {
    element,
    fits: takesWidth,
    fill(shapes, alone) {
      const withALine = shapes.filter(takesWidth);
      for (const section of sections) section.fill?.(withALine, alone);
    },
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

const sharedOf = (values: readonly number[]) =>
  values.every((value) => value === values[0]) ? (values[0] ?? null) : null;

interface SliderOptions {
  readonly id: string;
  readonly label: string;
  readonly max: number;
  readonly unit: "%" | "";
  readonly mixed: string;
  readonly onCommit: (value: number) => void;
  /** True for a slider that is a part of the details by itself, not a field of one */
  readonly asPart?: boolean;
}

function slider({ id, label, max, unit, mixed, onCommit, asPart }: SliderOptions) {
  const input = el("input", "p2d-inspector-range");
  input.type = "range";
  input.min = "0";
  input.max = String(max);
  input.step = "1";
  input.id = id;
  const name = labelFor(label, id);
  const output = el("output", "p2d-inspector-value");
  output.htmlFor = id;
  let shown: number | null = null;
  const say = (text: string) => {
    output.value = text;
    input.setAttribute("aria-valuetext", text);
  };
  input.oninput = () => say(`${input.value}${unit}`);
  input.onchange = () => {
    const value = Number(input.value);
    if (value !== shown) onCommit(value);
  };
  return {
    element: asPart ? part(name, input, output) : row(name, input, output),
    name,
    input,
    show(values: readonly number[]) {
      const [first = 0] = values;
      shown = sharedOf(values);
      input.max = String(Math.max(max, Math.ceil(first)));
      input.value = String(first);
      say(shown === null ? mixed : `${round2(shown)}${unit}`);
    },
  };
}

function opacitySection(env: Env): Section {
  const { element, show } = slider({
    id: `${env.id}-opacity`,
    label: env.editor.labels.opacity,
    max: 100,
    unit: "%",
    mixed: env.editor.labels.mixed,
    asPart: true,
    onCommit: (percent) =>
      env.restyle({ globalAlpha: percent === 100 ? undefined : percent / 100 }),
  });
  const percentOf = ({ globalAlpha = 1 }: PathStyle) => Math.round(globalAlpha * 100);
  return {
    element,
    fill: (shapes) => show(shapes.map((shape) => percentOf(shape.style))),
  };
}

const scaleOf = ({ transform }: ShapeData) => {
  const [a, b, c, d] = transform ?? [1, 0, 0, 1];
  return Math.sqrt(Math.abs(a * d - b * c)) || 1;
};

function textSection(env: Env): Section {
  const { editor, id } = env;
  const { drawing, labels } = editor;
  const write = (change: (shape: ShapeData) => Partial<ShapeText>) => {
    if (editor.disabled) return;
    const changes = drawing.selection.shapes.flatMap((shape) => {
      if (!shape.text) return [];
      const text = { ...shape.text, ...change(shape) };
      return [{ id: shape.id, text, d: textBox(text) }];
    });
    try {
      drawing.update(changes);
    } catch (e) {
      if (!isValidationError(e)) throw e;
    }
  };

  const size = el("input");
  size.type = "number";
  size.min = "0";
  size.step = "any";
  size.id = `${id}-text-size`;
  const commit = () => {
    const text = size.value;
    if (text === size.defaultValue) return;
    const next = Number(text);
    if (text.trim() !== "" && next > 0 && next < Infinity) {
      write((shape) => ({ size: +(next / scaleOf(shape)).toPrecision(12) }));
    }
    size.value = size.defaultValue;
  };
  size.onchange = commit;
  size.onkeydown = (event) => {
    if (event.key === "Enter") commit();
  };

  const font = el("select");
  font.id = `${id}-font`;
  for (const [value, name] of [
    ["sans-serif", labels.fontSansSerif],
    ["serif", labels.fontSerif],
    ["monospace", labels.fontMonospace],
  ] as const) {
    font.append(new Option(name, value));
  }
  font.onchange = () => write(() => ({ family: font.value as ShapeText["family"] }));

  const element = el("div", "p2d-inspector-part p2d-inspector-fields");
  element.append(
    row(labelFor(labels.textSize, size.id), size),
    row(labelFor(labels.font, font.id), font),
  );
  return {
    element,
    fits: ({ text }) => !!text,
    fill(shapes) {
      const texts = shapes.flatMap((shape) =>
        shape.text ? [{ ...shape.text, size: round2(shape.text.size * scaleOf(shape)) }] : [],
      );
      const shared = sharedOf(texts.map((text) => text.size));
      size.defaultValue = shared === null ? "" : String(shared);
      size.value = size.defaultValue;
      size.placeholder = shared === null ? labels.mixed : "";
      const [first, ...rest] = texts.map((text) => text.family);
      font.value = (rest.every((family) => family === first) && first) || "";
    },
  };
}

const LINK_ICON: SvgChild[] = [
  "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1",
  "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
];

function numberCell(
  id: string,
  name: string,
  valid: (value: number) => boolean,
  apply: (value: number) => void,
  min?: string,
) {
  const input = el("input");
  input.type = "number";
  input.step = "any";
  input.id = id;
  if (min) input.min = min;
  const label = labelFor(name, id);
  const cell = el("div", "p2d-inspector-cell");
  cell.append(label, input);
  const commit = () => {
    const text = input.value;
    if (text === input.defaultValue) return;
    const value = Number(text);
    if (text.trim() !== "" && Number.isFinite(value) && valid(value)) apply(value);
    input.value = input.defaultValue;
  };
  input.onchange = commit;
  input.onkeydown = (event) => {
    if (event.key === "Enter") commit();
  };
  const show = (value: number | null) => {
    input.defaultValue = value === null ? "" : String(round2(value));
    input.value = input.defaultValue;
  };
  return { cell, label, input, show };
}

const NEW_SHADOW = {
  shadowColor: "#00000066",
  shadowBlur: 8,
  shadowOffsetX: 4,
  shadowOffsetY: 4,
} as const satisfies PathStyle;
const NO_SHADOW = {
  shadowColor: undefined,
  shadowBlur: undefined,
  shadowOffsetX: undefined,
  shadowOffsetY: undefined,
} as const satisfies PathStyle;

const UNADJUSTED = { grayscale: 0, sepia: 0, brightness: 1, contrast: 1 } as const;
type Adjustment = keyof typeof UNADJUSTED;
const ADJUSTMENTS = Object.keys(UNADJUSTED) as Adjustment[];

const adjustmentsOf = (image: ShapeImage | undefined) =>
  image && ADJUSTMENTS.map((key) => image[key] ?? UNADJUSTED[key]);

function adjusted(image: ShapeImage, changes: Partial<Record<Adjustment, number>>): ShapeImage {
  const next: { -readonly [K in keyof ShapeImage]: ShapeImage[K] } = { ...image, ...changes };
  for (const key of ADJUSTMENTS) if (next[key] === UNADJUSTED[key]) delete next[key];
  return next;
}

const hasEffects = ({ style, image }: ShapeData) =>
  style.blur !== undefined ||
  Object.keys(NO_SHADOW).some((key) => style[key as keyof typeof NO_SHADOW] !== undefined) ||
  ADJUSTMENTS.some((key) => image?.[key] !== undefined);

const MAX_BLUR = 50;

function effectsSection(env: Env): Section {
  const { editor, id } = env;
  const { drawing, labels } = editor;
  const lastShadows = new Map<string, PathStyle>();

  const startOfShadow = ({ id: shape, style }: ShapeData): PathStyle =>
    style.shadowColor === undefined ? (lastShadows.get(shape) ?? NEW_SHADOW) : {};
  const changeShadow = (change: PathStyle) =>
    env.restyle((shape) => ({ ...startOfShadow(shape), ...change }));

  const name = el("span", "", labels.shadow);
  name.id = `${id}-shadow`;
  const on = el("input");
  on.type = "checkbox";
  const onLabel = el("label", "p2d-inspector-none");
  onLabel.append(on, labels.shadowOn);
  on.onchange = () => (on.checked ? changeShadow({}) : env.restyle(NO_SHADOW));
  const color = createColorControl({
    id: `${id}-shadow-color`,
    label: labels.shadow,
    labels,
    mode: "field",
    editor,
    advanced: env.advancedColor,
    onCommit: (shadowColor) => changeShadow({ shadowColor }),
    onClear: () => env.restyle(NO_SHADOW),
  });
  const lengthSlider = (key: "shadowBlur" | "blur", write: (style: PathStyle) => void) =>
    slider({
      id: `${id}-${key}`,
      label: labels.blur,
      max: MAX_BLUR,
      unit: "",
      mixed: labels.mixed,
      onCommit: (value) => write({ [key]: value || undefined }),
    });
  const softness = lengthSlider("shadowBlur", changeShadow);
  const offsets = (["shadowOffsetX", "shadowOffsetY"] as const).map((key) => ({
    key,
    ...numberCell(
      `${id}-${key}`,
      key === "shadowOffsetX" ? "X" : "Y",
      () => true,
      (value) => changeShadow({ [key]: value || undefined }),
    ),
  }));
  for (const { input, label } of [{ input: softness.input, label: softness.name }, ...offsets]) {
    label.id = `${input.id}-name`;
    input.setAttribute("aria-labelledby", `${name.id} ${label.id}`);
  }

  const shadow = el("div", "p2d-inspector-group");
  shadow.setAttribute("role", "group");
  shadow.setAttribute("aria-labelledby", name.id);
  const pair = rowOf(
    "p2d-inspector-pair",
    offsets.map(({ cell }) => cell),
  );
  const settingsOfTheShadow = rowOf("p2d-inspector-nested", [softness.element, pair]);
  shadow.append(row(name, onLabel, color.element), settingsOfTheShadow);

  const blur = lengthSlider("blur", env.restyle);

  const adjust = ADJUSTMENTS.map((key) =>
    slider({
      id: `${id}-${key}`,
      label: labels[key],
      max: UNADJUSTED[key] === 0 ? 100 : 200,
      unit: "%",
      mixed: labels.mixed,
      onCommit(percent) {
        if (editor.disabled) return;
        drawing.update(
          drawing.selection.shapes.flatMap(({ id: shape, image }) =>
            image ? [{ id: shape, image: adjusted(image, { [key]: percent / 100 }) }] : [],
          ),
        );
      },
    }),
  );
  const pictures = rowOf(
    "p2d-inspector-group",
    adjust.map((one) => one.element),
  );

  const reset = el("button", "p2d-button", labels.resetEffects);
  reset.type = "button";
  reset.onclick = () => {
    const shapes = drawing.selection.shapes.filter(hasEffects);
    if (shapes.length === 0 || editor.disabled) return;
    drawing.update(
      shapes.map((shape) => ({
        id: shape.id,
        style: { ...NO_SHADOW, blur: undefined },
        ...(shape.image && { image: adjusted(shape.image, UNADJUSTED) }),
      })),
    );
    for (const shape of shapes) lastShadows.delete(shape.id);
  };

  const element = details("effects");
  const body = el("div", "p2d-inspector-body");
  body.append(shadow, blur.element, pictures, rowOf("p2d-inspector-actions", [reset]));
  element.append(el("summary", "", labels.effects), body);

  const show = (shapes: readonly ShapeData[]) => {
    const styles = shapes.map((shape) => shape.style);
    for (const { id: shape, style } of shapes) {
      if (style.shadowColor === undefined) continue;
      const { shadowColor, shadowBlur, shadowOffsetX, shadowOffsetY } = style;
      lastShadows.set(shape, { shadowColor, shadowBlur, shadowOffsetX, shadowOffsetY });
    }
    const colors = styles.map((style) => style.shadowColor);
    const shown = colors.find((value) => value !== undefined);
    const off = shown === undefined;
    on.checked = !off;
    on.indeterminate = !off && colors.includes(undefined);
    color.sync(
      shown,
      NEW_SHADOW.shadowColor,
      off,
      undefined,
      colors.some((value) => value !== shown),
    );
    // Without a shadow there is nothing to set: only the box that gives the shape one is shown
    color.element.hidden = off;
    settingsOfTheShadow.hidden = off;
    softness.show(styles.map((style) => style.shadowBlur ?? 0));
    softness.input.disabled = off;
    for (const { key, input, show: showOffset } of offsets) {
      const shared = sharedOf(styles.map((style) => style[key] ?? 0));
      showOffset(shared);
      input.placeholder = shared === null ? labels.mixed : "";
      input.disabled = off;
    }
    blur.show(styles.map((style) => style.blur ?? 0));
  };
  return {
    element,
    fill(shapes) {
      show(shapes);
      const images = shapes.flatMap(({ image }) => (image ? [image] : []));
      pictures.hidden = images.length === 0;
      ADJUSTMENTS.forEach((key, i) => {
        adjust[i]?.show(images.map((image) => Math.round((image[key] ?? UNADJUSTED[key]) * 100)));
      });
    },
    stop: color.destroy,
  };
}

type MotionType = ShapeMotion["type"];

const NEW_MOTIONS: { readonly [T in MotionType]: Extract<ShapeMotion, { readonly type: T }> } = {
  move: { type: "move", x: 100, y: 0, duration: 1 },
  rotate: { type: "rotate", turns: 1, duration: 1 },
  scale: { type: "scale", scale: 1.5, duration: 1 },
  fade: { type: "fade", to: "in", duration: 1 },
  blink: { type: "blink", duration: 1 },
  draw: { type: "draw", duration: 2 },
  morph: NEW_MORPH,
};

const atLeast0 = (value: number) => value >= 0;

/** The fields that a motion and a filter have in common. `id` is what their own ids begin with. */
function timing(labels: Labels, id: string, nameOfStay: string, change: (values: object) => void) {
  const number = (key: string, name: string, valid: (value: number) => boolean, min?: string) => ({
    key,
    ...numberCell(`${id}-${key}`, name, valid, (value) => change({ [key]: value }), min),
  });
  const times = [
    number("duration", labels.motionDuration, (value) => value > 0, "0"),
    number("delay", labels.motionDelay, atLeast0, "0"),
    number("stay", nameOfStay, atLeast0, "0"),
  ];
  const repeats = segments<NonNullable<ShapeMotion["repeat"]>>(
    `${id}-repeat`,
    labels.motionRepeat,
    [
      ["once", labels.repeatOnce],
      ["loop", labels.repeatLoop],
      ["alternate", labels.repeatAlternate],
    ],
    (repeat) => change({ repeat }),
  );
  const easing = el("select");
  easing.id = `${id}-easing`;
  for (const [value, name] of [
    ["linear", labels.easeLinear],
    ["ease-in", labels.easeIn],
    ["ease-out", labels.easeOut],
    ["ease-in-out", labels.easeInOut],
  ] as const) {
    easing.append(new Option(name, value));
  }
  easing.onchange = () => change({ easing: easing.value });
  const easingCell = rowOf("p2d-inspector-cell", [
    labelFor(labels.motionEasing, easing.id),
    easing,
  ]);
  const timesPair = pairOf([...times, { cell: easingCell }]);
  timesPair.classList.add("p2d-motion-times");
  return { number, times, repeats, easing, easingCell, timesPair };
}

const pairOf = (cells: readonly { readonly cell: HTMLElement }[]) =>
  rowOf(
    "p2d-inspector-pair",
    cells.map(({ cell }) => cell),
  );

/** Each number in its field. A field without one is hidden. */
function showNumbers(
  cells: readonly (ReturnType<typeof numberCell> & { readonly key: string })[],
  values: Readonly<Record<string, unknown>>,
): void {
  for (const { key, cell, show } of cells) {
    const value = values[key];
    cell.hidden = typeof value !== "number";
    if (typeof value === "number") show(value);
  }
}

function actionButton(name: string, click: () => void): HTMLButtonElement {
  const b = el("button", "p2d-button", name);
  b.type = "button";
  b.onclick = () => {
    focusAlsoInSafari(b);
    click();
  };
  return b;
}

function motionSection(env: Env, playback: Playback): Section {
  const { editor, id } = env;
  const { drawing, labels } = editor;

  const write = (motion: ShapeMotion | null) => {
    const target = motionTargetOf(drawing);
    if (!target || editor.disabled) return;
    // The other form of it is in no shape, so it would be lost
    if (motion?.type !== "morph" && hasPathMorph(drawing)) replacePathMorph(drawing, motion);
    else drawing.update([{ id: target.id, motion }]);
  };
  const change = (values: object) => {
    const motion = motionTargetOf(drawing)?.motion;
    if (motion) write({ ...motion, ...values } as ShapeMotion);
  };

  const kind = el("select");
  kind.id = `${id}-motion`;
  for (const [value, name] of [
    ["", labels.none],
    ["move", labels.motionMove],
    ["rotate", labels.motionRotate],
    ["scale", labels.motionScale],
    ["fade", labels.motionFade],
    ["blink", labels.motionBlink],
    ["draw", labels.motionDraw],
  ] as const) {
    kind.append(new Option(name, value));
  }
  const morph = new Option(labels.motionMorph, "morph");
  kind.append(morph);
  kind.onchange = () => {
    if (!kind.value) return write(null);
    const { duration, delay, repeat, easing } = motionTargetOf(drawing)?.motion ?? {};
    write({
      ...NEW_MOTIONS[kind.value as MotionType],
      ...(duration !== undefined && { duration }),
      ...(delay !== undefined && { delay }),
      ...(repeat !== undefined && { repeat }),
      ...(easing !== undefined && { easing }),
    });
  };

  const { number, times, repeats, easing, timesPair } = timing(
    labels,
    `${id}-motion`,
    labels.motionStay,
    change,
  );
  const any = () => true;
  const amounts = [
    number("x", "X", any),
    number("y", "Y", any),
    number("turns", labels.motionTurns, any),
    number("scale", labels.motionTimes, atLeast0, "0"),
  ];
  const amountsPair = pairOf(amounts);
  const inOrOut = (type: "fade" | "draw", name: string) =>
    segments<"in" | "out" | "in-out">(
      `${id}-motion-${type}-to`,
      name,
      [
        ["in", labels.fadeIn],
        ["out", labels.fadeOut],
        ["in-out", labels.fadeInOut],
      ],
      (to) => change({ to }),
    );
  const fade = inOrOut("fade", labels.motionFade);
  const draw = inOrOut("draw", labels.motionDraw);
  const order = segments<NonNullable<Extract<ShapeMotion, { readonly type: "draw" }>["order"]>>(
    `${id}-motion-order`,
    labels.drawOrder,
    [
      ["sequence", labels.drawInSequence],
      ["together", labels.drawTogether],
    ],
    (value) => change({ order: value }),
  );
  const preview = actionButton(labels.previewMotion, () => {
    const target = motionTargetOf(drawing);
    if (target) playback.preview(target.id);
  });
  const remove = actionButton(labels.removeMotion, () => {
    write(null);
    kind.focus();
  });

  const split = actionButton(labels.splitMorph, () => {
    if (!editor.disabled) splitMorph(drawing);
  });

  const moving = rowOf("p2d-inspector-group", [
    amountsPair,
    fade.element,
    draw.element,
    order.element,
    timesPair,
    repeats.element,
    rowOf("p2d-inspector-actions", [preview, split, remove]),
  ]);
  const element = details("motion");
  const body = el("div", "p2d-inspector-body");
  const make = actionButton(labels.makeMorph, () => {
    if (!editor.disabled && morphSelected(drawing)) kind.focus();
  });
  const pair = rowOf("p2d-inspector-actions", [make]);
  body.append(row(labelFor(labels.motionKind, kind.id), kind), moving, pair);
  element.append(el("summary", "", labels.motion), body);

  const isGroup = (target: string) => !drawing.shapes.some((shape) => shape.id === target);
  const fill = () => {
    const target = motionTargetOf(drawing);
    const motion = target?.motion;
    kind.disabled = !target;
    pair.hidden = !!motion;
    make.disabled = !morphPairOf(drawing);
    split.hidden = !hasPathMorph(drawing);
    morph.disabled = !target || (motion?.type !== "morph" && !canMorph(drawing, target.id));
    kind.value = motion?.type ?? "";
    // Each of several shapes can have its own, so none is named
    if (!target) kind.selectedIndex = -1;
    moving.hidden = !motion;
    if (!motion) return;
    const values: Readonly<Record<string, unknown>> = {
      delay: 0,
      ...motion,
      stay: "to" in motion && motion.to === "in-out" ? (motion.stay ?? 1) : undefined,
    };
    showNumbers([...amounts, ...times], values);
    amountsPair.hidden = amounts.every(({ cell }) => cell.hidden);
    fade.element.hidden = motion.type !== "fade";
    if (motion.type === "fade") fade.show(motion.to);
    draw.element.hidden = motion.type !== "draw";
    if (motion.type === "draw") draw.show(motion.to ?? "in");
    order.element.hidden = motion.type !== "draw" || !isGroup(target.id);
    if (motion.type === "draw") order.show(motion.order ?? "sequence");
    easing.value = motion.easing ?? (motion.type === "draw" ? "linear" : "ease-in-out");
    repeats.show(motion.repeat ?? "once");
    preview.disabled = !playback.moves(target.id);
  };
  return { element, fill };
}

const NEW_FILTERS: Readonly<Record<ShapeFilter["type"], ShapeFilter>> = {
  glitch: { type: "glitch", amount: 12, duration: 2, repeat: "loop" },
  mosaic: { type: "mosaic", amount: 32, to: "in", duration: 1.5 },
};

/** Shows the first filter. Others, which only code can give, stay after it. */
function filterSection(env: Env, playback: Playback): Section {
  const { editor, id } = env;
  const { drawing, labels } = editor;

  const write = (filter: ShapeFilter | undefined) => {
    const target = filterTargetOf(drawing);
    if (!target || editor.disabled) return;
    const others = target.filters.slice(1).filter(({ type }) => type !== filter?.type);
    drawing.update([{ id: target.id, filter: filter ? [filter, ...others] : others }]);
  };
  const change = (values: object) => {
    const filter = filterTargetOf(drawing)?.filters[0];
    if (filter) write({ ...filter, ...values });
  };

  const kind = el("select");
  kind.id = `${id}-filter`;
  kind.append(
    new Option(labels.none, ""),
    new Option(labels.filterGlitch, "glitch"),
    new Option(labels.filterMosaic, "mosaic"),
  );
  kind.onchange = () => {
    const type = kind.value as ShapeFilter["type"] | "";
    if (!type) return write(undefined);
    write({ ...(filterTargetOf(drawing)?.filters[0] ?? NEW_FILTERS[type]), type });
  };

  const { number, times, repeats, easing, easingCell, timesPair } = timing(
    labels,
    `${id}-filter`,
    labels.filterStay,
    change,
  );
  const amount = number("amount", labels.filterAmount, atLeast0, "0");
  const to = el("select");
  to.id = `${id}-filter-to`;
  to.append(
    new Option(labels.filterSteady, ""),
    new Option(labels.filterWeaker, "in"),
    new Option(labels.filterStronger, "out"),
    new Option(labels.fadeInOut, "in-out"),
  );
  to.onchange = () => change({ to: to.value || undefined });
  const toCell = rowOf("p2d-inspector-cell", [labelFor(labels.filterChange, to.id), to]);
  const preview = actionButton(labels.previewMotion, () => {
    const target = filterTargetOf(drawing);
    if (target) playback.preview(target.id);
  });
  const remove = actionButton(labels.removeFilter, () => {
    write(undefined);
    kind.focus();
  });
  const settings = rowOf("p2d-inspector-group", [
    pairOf([amount, { cell: toCell }]),
    timesPair,
    repeats.element,
    rowOf("p2d-inspector-actions", [preview, remove]),
  ]);

  const element = details("filter");
  const body = el("div", "p2d-inspector-body");
  // The fields have the names of those of a motion
  body.setAttribute("role", "group");
  body.setAttribute("aria-label", labels.filter);
  body.append(row(labelFor(labels.motionKind, kind.id), kind), settings);
  element.append(el("summary", "", labels.filter), body);

  const fill = () => {
    const target = filterTargetOf(drawing);
    const filter = target?.filters[0];
    kind.disabled = !target;
    kind.value = filter?.type ?? "";
    if (!target) kind.selectedIndex = -1;
    settings.hidden = !filter;
    if (!filter) return;
    showNumbers([amount, ...times], {
      amount: 16,
      delay: 0,
      ...filter,
      stay: filter.to === "in-out" ? (filter.stay ?? 1) : undefined,
    });
    to.value = filter.to ?? "";
    easingCell.hidden = !filter.to;
    easing.value = filter.easing ?? "ease-in-out";
    repeats.show(filter.repeat ?? "once");
    preview.disabled = !playback.moves(target.id);
  };
  return { element, fill };
}

function openShape(env: Env) {
  const shape = env.shape();
  const commands = shape?.d === undefined ? null : parsePath(shape.d);
  return shape && commands && !env.editor.disabled ? { shape, commands } : null;
}

type GeometryKey = "x" | "y" | "width" | "height" | "angle" | "radius";

const degreesOf = ({ turn: [cos, sin] }: Upright): number => {
  const degrees = round2((Math.atan2(sin, cos) * 180) / Math.PI);
  return degrees === -180 ? 180 : degrees;
};

function geometrySection(env: Env): Section {
  const { editor, id } = env;
  const { drawing, labels } = editor;
  const element = details("geometry");
  const body = el("div", "p2d-inspector-body p2d-inspector-geometry");
  element.append(el("summary", "", labels.positionAndSize), body);

  const fields = {} as Record<GeometryKey, HTMLInputElement>;
  const cells = {} as Record<GeometryKey, HTMLElement>;
  const shows = {} as Record<GeometryKey, (value: number | null) => void>;
  const lock = el("button", "p2d-button p2d-lock");
  lock.type = "button";
  lock.setAttribute("aria-pressed", "true");
  lock.setAttribute("aria-label", labels.lockAspect);
  lock.title = labels.lockAspect;
  const icon = el("span", "p2d-icon");
  icon.append(createSvgIcon(...LINK_ICON));
  lock.append(icon);
  lock.onclick = () =>
    lock.setAttribute("aria-pressed", String(lock.getAttribute("aria-pressed") !== "true"));

  const open = () => {
    const found = openShape(env);
    return found?.shape.bounds ? { ...found, bounds: found.shape.bounds } : null;
  };
  const move = (axis: "x" | "y") => (value: number) => {
    const found = open();
    if (!found) return;
    const by = value - found.bounds[axis];
    const [dx, dy] = axis === "x" ? [by, 0] : [0, by];
    drawing.update([
      {
        id: found.shape.data.id,
        transform: new DOMMatrix().translate(dx, dy).multiply(found.shape.transform),
      },
    ]);
  };
  const openUpright = () => {
    const shape = env.shape();
    if (!shape || editor.disabled) return null;
    const upright = uprightOf(shape.data);
    const commands = upright && parsePath(upright.d);
    return upright?.bounds && commands
      ? { data: shape.data, upright, bounds: upright.bounds, commands }
      : null;
  };
  const resize = (axis: "width" | "height") => (value: number) => {
    const found = openUpright();
    if (!found) return;
    const { bounds, commands, data, upright } = found;
    let [width, height] = [bounds.width, bounds.height];
    if (lock.getAttribute("aria-pressed") === "true" && width > 0 && height > 0) {
      const scale = Math.max(value / bounds[axis], 1 / width, 1 / height);
      [width, height] = [width * scale, height * scale];
    } else if (axis === "width") width = value;
    else height = value;
    const sx = bounds.width > 0 ? width / bounds.width : 1;
    const sy = bounds.height > 0 ? height / bounds.height : 1;
    if (data.image) {
      drawing.update([scaledByTransform(data, upright, bounds, sx, sy)]);
      return;
    }
    const box = detectBoxShape(commands);
    const next = box
      ? buildBoxPath(box.kind, bounds.x, bounds.y, width, height, box.radius)
      : scalePath(commands, bounds.x, bounds.y, sx, sy);
    drawing.update([reshaped(data, serializePath(next), upright)]);
  };
  const round = (value: number) => {
    const found = openUpright();
    const box = found && detectBoxShape(found.commands);
    if (!found || !box || box.kind === "ellipse") return;
    const { x, y, width, height } = box;
    const kind = value > 0 ? "roundRect" : "rect";
    const next = serializePath(buildBoxPath(kind, x, y, width, height, value));
    drawing.update([reshaped(found.data, next, found.upright)]);
  };

  const rotate = (degrees: number) => {
    const shape = env.shape();
    if (!shape || editor.disabled) return;
    const upright = uprightOf(shape.data);
    if (!upright?.bounds) return;
    const { bounds, turn, rest } = upright;
    const [x, y] = [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2];
    const center = new DOMMatrix([...turn]).transformPoint({ x, y });
    drawing.update([
      {
        id: shape.data.id,
        transform: new DOMMatrix()
          .translate(center.x, center.y)
          .rotate(degrees)
          .translate(-x, -y)
          .multiply(new DOMMatrix([...rest])),
      },
    ]);
  };

  const make = (
    key: GeometryKey,
    name: string,
    valid: (value: number) => boolean,
    apply: (value: number) => void,
  ) => {
    const min = key === "radius" ? "0" : key === "width" || key === "height" ? "1" : undefined;
    const { cell, input, show } = numberCell(`${id}-${key}`, name, valid, apply, min);
    fields[key] = input;
    cells[key] = cell;
    shows[key] = show;
    return cell;
  };
  const any = () => true;
  const atLeast1 = (value: number) => value >= 1;
  const row2 = (...children: HTMLElement[]) => rowOf("p2d-inspector-pair", children);
  const sizes = row2(
    make("width", "W", atLeast1, resize("width")),
    make("height", "H", atLeast1, resize("height")),
    lock,
  );
  body.append(
    row2(make("x", "X", any, move("x")), make("y", "Y", any, move("y"))),
    sizes,
    row2(
      make("angle", labels.angle, any, rotate),
      make("radius", labels.cornerRadius, (value) => value >= 0, round),
    ),
  );

  const show = (key: GeometryKey, value: number | null, off = value === null) => {
    shows[key](value);
    fields[key].disabled = off;
  };
  return {
    element,
    fill(shapes, alone) {
      sizes.hidden = shapes.every(({ text }) => text);
      cells.radius.hidden = !shapes.some(takesWidth);
      const bounds = alone?.bounds ?? null;
      const upright = bounds && alone ? uprightOf(alone.data) : null;
      const { width, height } = upright?.bounds ?? bounds ?? { width: null, height: null };
      show("x", bounds?.x ?? null);
      show("y", bounds?.y ?? null);
      show("width", width, !width);
      show("height", height, !height);
      lock.disabled = !width || !height;
      show("angle", upright?.bounds ? degreesOf(upright) : null);
      const commands = upright && alone && takesWidth(alone.data) ? parsePath(upright.d) : null;
      const box = commands && detectBoxShape(commands);
      show("radius", box && box.kind !== "ellipse" ? box.radius : null);
    },
  };
}

const MAX_POINTS = 30;

interface PointPair {
  readonly names: readonly [string, string];
  readonly at: number;
  readonly edit: (commands: readonly Cmd[], index: number, x: number, y: number) => Cmd[] | null;
}

const anchor: PointPair = { names: ["X", "Y"], at: -2, edit: moveAnchor };
const control = (names: PointPair["names"], which: 1 | 2): PointPair => ({
  names,
  at: which * 2 - 1,
  edit: (commands, index, x, y) => moveControl(commands, index, which, x, y),
});

const PAIRS: Readonly<Record<string, readonly PointPair[]>> = {
  M: [anchor],
  L: [anchor],
  Q: [anchor, control(["Q X", "Q Y"], 1)],
  C: [anchor, control(["C1 X", "C1 Y"], 1), control(["C2 X", "C2 Y"], 2)],
  A: [anchor, control(["RX", "RY"], 1)],
};

function pointsSection(env: Env) {
  const { editor, id } = env;
  const { labels } = editor;
  const element = details("points");
  const list = el("div", "p2d-points");
  const more = el("button", "p2d-button p2d-points-all");
  more.type = "button";
  element.append(el("summary", "", labels.points), list, more);

  let all = false;
  let key = "";
  let commands: readonly Cmd[] = [];
  let syncs: { index: number; sync(cmd: Cmd): void }[] = [];

  const rowOf = (index: number, n: number) => {
    const cmd = commands[index] as Cmd;
    const group = el("div", "p2d-point");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", `${cmd[0]} ${n + 1}`);
    const badge = el("span", "p2d-point-kind", cmd[0]);
    badge.setAttribute("aria-hidden", "true");
    const grid = el("div", "p2d-point-grid");
    group.append(badge, grid);
    const shows: ((cmd: Cmd) => void)[] = [];
    for (const [p, { names, at, edit }] of (PAIRS[cmd[0]] ?? []).entries()) {
      for (const axis of [0, 1] as const) {
        const radius = cmd[0] === "A" && p > 0;
        const { cell, show } = numberCell(
          `${id}-pt${index}-${p}-${axis}`,
          names[axis],
          (value) => !radius || value > 0,
          (value) => {
            const found = openShape(env);
            const now = found?.commands[index];
            if (!found || !now) return;
            const start = at < 0 ? now.length + at : at;
            const pair = [now[start] as number, now[start + 1] as number];
            pair[axis] = value;
            const next = edit(found.commands, index, pair[0] as number, pair[1] as number);
            const d = next && serializePath(next);
            if (d && d !== found.shape.d) env.reshape(found.shape, d);
          },
          radius ? "0.01" : undefined,
        );
        grid.append(cell);
        shows.push((now) => show(now[(at < 0 ? now.length + at : at) + axis] as number));
      }
    }
    syncs.push({
      index,
      sync(now) {
        for (const show of shows) show(now);
      },
    });
    return group;
  };

  const render = (focusRow?: number) => {
    const draws = commands.flatMap(([letter], i) => (letter === "Z" ? [] : [i]));
    const shown = all ? draws : draws.slice(0, MAX_POINTS);
    const next = `${all}${commands.map(([letter]) => letter).join("")}`;
    if (next !== key) {
      key = next;
      syncs = [];
      list.replaceChildren(...shown.map((index, n) => rowOf(index, n)));
    }
    for (const { index, sync } of syncs) sync(commands[index] as Cmd);
    more.hidden = all || draws.length <= MAX_POINTS;
    more.textContent = labels.showAllPoints.replace("{count}", String(draws.length));
    if (focusRow !== undefined) list.children[focusRow]?.querySelector("input")?.focus();
  };
  more.onclick = () => {
    all = true;
    render(MAX_POINTS);
  };

  return {
    element,
    reset() {
      all = false;
    },
    fill(next: readonly Cmd[]) {
      commands = next;
      render();
    },
  };
}

interface Problem {
  readonly index: number;
  readonly message: string;
}

function problemOf(
  issue: { readonly offset?: number; readonly message: string } | undefined,
): Problem {
  if (!issue) return { index: 0, message: "" };
  return { index: issue.offset ?? 0, message: issue.message };
}

function pathSection(env: Env): Section {
  const { editor, id } = env;
  const { drawing, labels } = editor;
  const element = details("path", "");
  const { field: text, line, say } = textField("textarea", `${id}-d-error`);
  text.rows = 4;
  text.setAttribute("aria-label", labels.pathData);
  const actions = el("div", "p2d-inspector-actions");
  const points = pointsSection(env);
  const quick = el("div", "p2d-inspector-actions");
  const toggle = el("button", "p2d-button");
  const edit = el("button", "p2d-button p2d-edit-points", labels.editPoints);
  edit.hidden = !canEditPoints(editor.tools);
  quick.append(toggle, edit);
  toggle.type = edit.type = "button";
  toggle.onclick = () => {
    const found = openShape(env);
    const next = found && toggleClosedPath(found.commands);
    if (found && next) env.reshape(found.shape, serializePath(next));
  };
  const editing = () => editor.points?.on ?? editor.tool === "edit";
  edit.onclick = () => editor.setTool(editing() ? editor.tool : "edit");
  const unwatch = editor.watch(() => {
    edit.setAttribute("aria-pressed", String(editing()));
  });
  element.append(el("summary", "", labels.pathData), quick, points.element, text, line, actions);

  let shown = "";
  let timer: ReturnType<typeof setTimeout> | undefined;

  const problem = (d: string): Problem | null => {
    if (!d.trim()) return { index: 0, message: "path data must start with M or m" };
    try {
      drawing.preview({ d });
      drawing.preview(null);
      return null;
    } catch (e) {
      if (!isValidationError(e)) throw e;
      return problemOf(e.issues[0]);
    }
  };
  const report = (found: Problem | null) =>
    say(
      found &&
        labels.invalidPath
          .replace("{at}", String(found.index + 1))
          .replace("{reason}", found.message),
    );
  const check = () => {
    clearTimeout(timer);
    const found = problem(text.value);
    report(found);
    return found;
  };
  const apply = (fromKey?: boolean) => {
    const shape = env.shape();
    const found = check();
    if (found && fromKey) text.setSelectionRange(found.index, found.index);
    if (found || !shape || text.value === shown || editor.disabled) return;
    try {
      env.reshape(shape, text.value);
    } catch (e) {
      if (!isValidationError(e)) throw e;
      report(problemOf(e.issues[0]));
    }
  };
  const revert = () => {
    clearTimeout(timer);
    text.value = shown;
    say(null);
  };

  text.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(check, CHECK_AFTER);
  };
  text.onchange = () => apply();
  text.onkeydown = (event) => {
    if (event.isComposing) return;
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) apply(true);
    else if (event.key === "Escape") revert();
    else return;
    event.preventDefault();
  };
  const decisions = (
    [
      [labels.apply, () => apply(true)],
      [labels.revert, revert],
    ] as const
  ).map(([name, act]) => {
    const b = el("button", "p2d-button", name);
    b.type = "button";
    b.onmousedown = (event) => event.preventDefault();
    b.onclick = act;
    return b;
  });
  actions.append(...decisions);

  return {
    element,
    fits: takesWidth,
    fill(_, alone) {
      const d = alone?.d;
      for (const field of [text, ...decisions]) field.disabled = d === undefined;
      shown = d ?? "";
      revert();
      const commands = d === undefined ? null : parsePath(d);
      points.fill(commands ?? []);
      points.element.hidden = !!alone && !commands;
      const closable = commands !== null && canToggleClosed(commands);
      toggle.disabled = !closable;
      edit.disabled = !alone;
      const isClosed = closable && commands.at(-1)?.[0] === "Z";
      toggle.textContent = isClosed ? labels.openPath : labels.closePath;
    },
    reset: points.reset,
    stop() {
      clearTimeout(timer);
      unwatch();
    },
  };
}

export function makeInspector(
  editor: Editor,
  advancedColor = true,
  playback?: Playback,
): Inspector {
  const { drawing } = editor;
  const id = `p2d-inspector-${++inspectors}`;
  const element = el("fieldset", "p2d-inspector");
  const title = el("legend");
  title.id = `${id}-title`;
  element.append(title);
  element.hidden = true;

  let shape: Shape | null = null;
  let many: readonly ShapeData[] = [];
  let seen = "";
  let named = "";
  let onlyTab: SettingsTab | undefined;
  const fits = ({ fits: fitsOne }: Section): boolean => !fitsOne || many.some(fitsOne);
  const hideWhatIsNotShown = () => {
    for (const tab of SETTINGS_TABS) {
      for (const section of sectionsOf[tab]) {
        section.element.hidden = !fits(section) || (!!onlyTab && tab !== onlyTab);
      }
    }
  };
  const showAll = () => {
    hideWhatIsNotShown();
    for (const section of sections) {
      if (fits(section)) section.fill?.(many, shape);
    }
  };
  const env: Env = {
    editor,
    id,
    advancedColor,
    shape: () => shape,
    restyle(style) {
      if (many.length === 0 || editor.disabled) return;
      try {
        drawing.update(
          many.map((on) => ({ id: on.id, style: typeof style === "function" ? style(on) : style })),
        );
      } catch (e) {
        if (!isValidationError(e)) throw e;
        showAll();
      }
    },
    reshape(on, d) {
      drawing.update([reshaped(on.data, d)]);
    },
  };
  const effects = effectsSection(env);
  const motion = playback && motionSection(env, playback);
  const filter = playback && filterSection(env, playback);
  const geometry = geometrySection(env);
  const colors = colorsSection(env);
  const sectionsOf: Record<SettingsTab, readonly Section[]> = {
    style: [
      colors,
      widthSection(env),
      opacitySection(env),
      textSection(env),
      styleDetailsSection(env),
    ],
    effects: [effects],
    motion: motion ? [motion] : [],
    filter: filter ? [filter] : [],
    position: [geometry, pathSection(env)],
  };
  const sections = SETTINGS_TABS.flatMap((tab) => sectionsOf[tab]);
  for (const section of sections) element.append(section.element);
  const namedByTheTab = { style: undefined, effects, motion, filter, position: geometry };

  return {
    element,
    title,
    tabs: () => (many.length > 0 ? SETTINGS_TABS.filter((tab) => sectionsOf[tab].some(fits)) : []),
    showOnly(tab) {
      if (tab === onlyTab) return;
      onlyTab = tab;
      if (tab) {
        element.dataset.p2dTab = tab;
        namedByTheTab[tab]?.element.setAttribute("open", "");
      } else delete element.dataset.p2dTab;
      if (many.length > 0) hideWhatIsNotShown();
    },
    focusColor() {
      if (colors.element.hidden || element.hidden) return false;
      colors.retargetToSelection();
      element.scrollTop = 0;
      const radio =
        colors.element.querySelector<HTMLInputElement>("input[type=radio]:checked:enabled") ??
        colors.element.querySelector<HTMLInputElement>("input[type=radio]:enabled");
      radio?.focus({ preventScroll: true });
      return !!radio;
    },
    update(name) {
      const { shapes } = drawing.selection;
      element.disabled = editor.disabled;
      element.hidden = shapes.length === 0;
      let key: string;
      let next: Shape | null = null;
      let heading = name;
      const targets = playback && [motionTargetOf(drawing), filterTargetOf(drawing)];
      if (shapes.length > 1) {
        heading =
          groupActionOf(drawing) === "ungroup"
            ? editor.labels.group
            : editor.labels.shapesSelected.replace("{count}", String(shapes.length));
        key = JSON.stringify([
          shapes.map((on) => [
            on.id,
            on.style,
            on.groups,
            adjustmentsOf(on.image),
            on.text && [on.text, on.transform],
          ]),
          targets,
        ]);
      } else {
        const [now] = shapes;
        if (!now) {
          shape = null;
          many = [];
          named = "";
          seen = "";
          return;
        }
        const { style } = now;
        const d = drawnPathData(now);
        const { bounds } = drawing.selection;
        const transform = new DOMMatrix(now.transform?.slice());
        key = JSON.stringify([
          now.id,
          style,
          d,
          transform.toString(),
          bounds,
          now.text,
          adjustmentsOf(now.image),
          playback && now.hidden,
          targets,
        ]);
        next = { data: now, style, d, transform, bounds };
      }
      title.textContent = heading;
      if (key === seen) return;
      shape = next;
      many = shapes;
      seen = key;
      if (heading !== named) {
        named = heading;
        for (const section of sections) section.reset?.();
      }
      showAll();
    },
    destroy() {
      for (const section of sections) section.stop?.();
      element.remove();
    },
  };
}
