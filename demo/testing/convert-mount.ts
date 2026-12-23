import type { ShapeData, ShapeDraft } from "path2draw";
import type { DrawingAppOptions } from "path2draw/ui";
import { page } from "vitest/browser";
import { fire, frames, key, setup } from "./app-main-mount.ts";
import { solidSrc } from "./pictures.ts";
import { later } from "./ui.ts";
import { until } from "./wait.ts";

export const PIXELS = { width: 200, height: 100 };
export const RED = "#e03131";
export const STRIPES = ["#1c7ed6", "#2f9e44", "#f08c00", "#862e9c"];

type Trace = Exclude<DrawingAppOptions["trace"], boolean | undefined>;
export interface TraceCall {
  readonly method: string | undefined;
  readonly colors: number | undefined;
  readonly detail: number | undefined;
  readonly signal: AbortSignal | undefined;
}

export function stripes(colors: number, detail: number): ShapeDraft[] {
  const width = PIXELS.width / colors;
  const height = PIXELS.height * (0.5 + detail / 2);
  const group = `stripes-${colors}-${Math.round(detail * 100)}`;
  return Array.from({ length: colors }, (_, i) => ({
    d: `M${i * width} 0H${(i + 1) * width}V${height}H${i * width}Z`,
    style: { fillStyle: STRIPES[i % STRIPES.length] as string },
    groups: [group],
  }));
}

/** Shapes in as many different colors. */
export const shades = (count: number): ShapeDraft[] =>
  Array.from({ length: count }, (_, i) => ({
    d: `M${i * 10} 0H${i * 10 + 10}V100H${i * 10}Z`,
    style: { fillStyle: `#${(i * 12 + 16).toString(16)}4060` },
  }));

export function tracer(
  give: (call: TraceCall, nth: number) => ShapeDraft[] | Promise<ShapeDraft[]>,
) {
  const calls: TraceCall[] = [];
  const trace: Trace = async (_image, options = {}) => {
    const { method, colors, detail, signal } = options;
    const call = { method, colors, detail, signal };
    calls.push(call);
    return give(call, calls.length);
  };
  return { trace, calls };
}

export const stripesTracer = () =>
  tracer(({ colors = 2, detail = 0.5 }) => stripes(colors, detail));

export const imageData = (id: string, more: Partial<ShapeData> = {}): ShapeData => ({
  id,
  z: "V",
  d: "M0 0H200V100H0Z",
  style: {},
  image: { src: solidSrc(RED, PIXELS.width, PIXELS.height), width: 200, height: 100 },
  transform: [1, 0, 0, 1, 300, 150],
  ...more,
});

const NAMES = { button: "Convert to shapes", cancel: "Cancel", convert: "Convert" };

export async function convertApp(
  options: DrawingAppOptions = {},
  { width = 1000, height = 600, image = imageData("picture") } = {},
) {
  await page.viewport(Math.max(width, 320), Math.max(height, 320));
  later(() => void page.viewport(1280, 800));
  const mounted = setup(
    { tool: "select", trace: stripesTracer().trace, ...options },
    width,
    height,
  );
  const { app, root, canvas } = mounted;
  const { drawing } = app;
  drawing.changeCanvas({});
  drawing.update([image]);
  drawing.select([image.id]);
  await frames();

  const bar = root.querySelector<HTMLElement>(".p2d-selection") as HTMLElement;
  const barButton = (name = NAMES.button) =>
    bar.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
  const loadThePanelWithoutOpeningIt = async () => {
    barButton(options.lang === "ja" ? "図形に変換" : NAMES.button)?.click();
    drawing.select([]);
    await until(() => root.querySelector(".p2d-convert") !== null);
    drawing.select([image.id]);
    await frames();
  };
  if (options.trace !== false) await loadThePanelWithoutOpeningIt();
  const panel = root.querySelector<HTMLElement>(".p2d-convert") as HTMLElement;
  const isOpen = () => panel?.checkVisibility() ?? false;
  const inputsOf = (type: string) => [
    ...(panel?.querySelectorAll<HTMLInputElement>(`input[type=${type}]`) ?? []),
  ];
  const [colors, detail] = inputsOf("range");
  const methods = inputsOf("radio");
  const methodNamed = (value: string) =>
    methods.find((radio) => radio.value === value) as HTMLInputElement;
  const swatches = () => inputsOf("color").filter((input) => input.checkVisibility());
  const [cancel, convert] = [...(panel?.querySelectorAll("button") ?? [])] as HTMLButtonElement[];
  const status = () => panel.querySelector("[role=status]")?.textContent ?? "";
  const isReady = () => convert?.getAttribute("aria-disabled") !== "true";
  const open = async () => {
    barButton()?.click();
    await until(isReady);
    await frames();
  };
  const slide = (slider: HTMLInputElement | undefined, value: number) => {
    if (!slider) throw new Error("there is no slider");
    slider.value = String(value);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const pickMethod = async (value: string) => {
    methodNamed(value).click();
    await until(isReady);
    await frames();
  };
  const changeColor = async (n: number, hex: string) => {
    const swatch = swatches()[n];
    if (!swatch) throw new Error(`there is no color ${n}`);
    swatch.value = hex;
    swatch.dispatchEvent(new Event("input", { bubbles: true }));
    await frames();
  };
  const screen = (x: number, y: number) => {
    const box = canvas.getBoundingClientRect();
    const from = drawing.pointOf({ clientX: box.left, clientY: box.top });
    const next = drawing.pointOf({ clientX: box.left + 100, clientY: box.top });
    const scale = 100 / (next.x - from.x);
    return { x: box.left + (x - from.x) * scale, y: box.top + (y - from.y) * scale };
  };
  const colorAt = (x: number, y: number) => {
    const box = canvas.getBoundingClientRect();
    const at = screen(x, y);
    const scale = canvas.width / box.width;
    const context = canvas.getContext("2d") as CanvasRenderingContext2D;
    const [r, g, b] = context.getImageData(
      Math.round((at.x - box.left) * scale),
      Math.round((at.y - box.top) * scale),
      1,
      1,
    ).data;
    return [r, g, b].join(",");
  };
  const tap = (x: number, y: number, pointerType: string) => {
    const at = screen(x, y);
    const init = { pointerType, clientX: at.x, clientY: at.y };
    fire(canvas, "pointerdown", [0, 0], init);
    fire(canvas, "pointerup", [0, 0], init);
  };
  return {
    ...mounted,
    drawing,
    bar,
    barButton,
    panel,
    isOpen,
    isReady,
    colors: colors as HTMLInputElement,
    detail: detail as HTMLInputElement,
    methodNamed,
    swatches,
    pickMethod,
    changeColor,
    cancel: cancel as HTMLButtonElement,
    convert: convert as HTMLButtonElement,
    status,
    open,
    slide,
    screen,
    colorAt,
    tap,
    press: (init: KeyboardEventInit, target: EventTarget = document.activeElement ?? root) =>
      key(target, init),
  };
}

export type ConvertApp = Awaited<ReturnType<typeof convertApp>>;

export const rgb = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)).join(",");
