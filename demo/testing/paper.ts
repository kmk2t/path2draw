export function paperBox(canvas: HTMLCanvasElement): DOMRect {
  const paper = canvas.parentElement?.querySelector(":scope > .p2d-app-paper");
  return (paper ?? canvas).getBoundingClientRect();
}

export function paperInBitmap(canvas: HTMLCanvasElement) {
  const box = canvas.getBoundingClientRect();
  const paper = paperBox(canvas);
  const scale = box.width > 0 ? canvas.width / box.width : 1;
  return {
    left: (paper.left - box.left) * scale,
    top: (paper.top - box.top) * scale,
    width: paper.width * scale,
    height: paper.height * scale,
  };
}
