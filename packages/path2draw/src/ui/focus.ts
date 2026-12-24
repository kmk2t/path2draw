export function focusOnce(canvas: HTMLCanvasElement): void {
  if (!canvas.hasAttribute("tabindex")) {
    canvas.tabIndex = -1;
    canvas.addEventListener("blur", () => canvas.removeAttribute("tabindex"), { once: true });
  }
  canvas.focus({ preventScroll: true });
}

export const focusAlsoInSafari = (button: HTMLButtonElement): void =>
  button.focus({ preventScroll: true });
