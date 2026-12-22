import { later } from "./ui.ts";

export function fakePhoneKeyboard() {
  const real = Object.getOwnPropertyDescriptor(window, "visualViewport") as PropertyDescriptor;
  const seen = Object.assign(new EventTarget(), {
    offsetLeft: 0,
    offsetTop: 0,
    width: innerWidth,
    height: innerHeight,
    scale: 1,
  });
  Object.defineProperty(window, "visualViewport", { configurable: true, get: () => seen });
  later(() => Object.defineProperty(window, "visualViewport", real));
  return {
    open(top: number) {
      seen.height = top;
      seen.dispatchEvent(new Event("resize"));
    },
    pan(offsetTop: number) {
      seen.offsetTop = offsetTop;
      seen.dispatchEvent(new Event("scroll"));
    },
    close() {
      seen.offsetTop = 0;
      seen.height = innerHeight;
      seen.dispatchEvent(new Event("resize"));
    },
  };
}

export function endOfText(field: HTMLTextAreaElement) {
  const LINE_HEIGHT_PER_SIZE = 1.2;
  const box = field.getBoundingClientRect();
  const lines = field.value.split("\n");
  const lineHeight = box.height / lines.length;
  const ctx = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
  ctx.font = `${lineHeight / LINE_HEIGHT_PER_SIZE}px ${getComputedStyle(field).fontFamily}`;
  const { width } = ctx.measureText(lines.at(-1) ?? "");
  return { x: box.left + width, top: box.bottom - lineHeight, bottom: box.bottom };
}
