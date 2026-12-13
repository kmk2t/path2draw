import type { Drawing, ShapeChanges } from "path2draw";

export function connect(
  from: Drawing,
  to: Drawing,
  sent: (shapes: ShapeChanges) => void = () => {},
): void {
  from.addEventListener("change", (event) => {
    if (event.applied || Object.keys(event.shapes).length === 0) return;
    const message = JSON.stringify(event.shapes);
    to.apply(JSON.parse(message));
    sent(event.shapes);
  });
}
