export interface Edges {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface FloatingBars {
  readonly atTheSides: boolean;
  readonly topWithItsGap?: Edges | undefined;
  readonly controls?: Edges | undefined;
  readonly layers?: Edges | undefined;
}

export const BESIDE_A_BAR_CSS_PX = 8;

export const wholeCanvas = ({ left, top, right, bottom }: Edges): Edges => ({
  left: 0,
  top: 0,
  right: right - left,
  bottom: bottom - top,
});

export function clearRoom(canvas: Edges, bars: FloatingBars): Edges {
  const { atTheSides, topWithItsGap, controls, layers } = bars;
  const whole = wholeCanvas(canvas);
  const room = { ...whole };
  if (atTheSides) {
    if (controls) room.left = controls.right - canvas.left + BESIDE_A_BAR_CSS_PX;
    if (topWithItsGap) room.right = topWithItsGap.left - canvas.left;
  } else {
    if (topWithItsGap) room.top = topWithItsGap.bottom - canvas.top;
    if (controls) room.bottom = controls.top - canvas.top - BESIDE_A_BAR_CSS_PX;
    if (layers) room.right = layers.left - canvas.left - BESIDE_A_BAR_CSS_PX;
  }
  return room.right > room.left && room.bottom > room.top ? room : whole;
}
