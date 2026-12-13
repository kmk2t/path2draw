import type { Drawing, ShapeChanges } from "path2draw";

/**
 * Sends the shapes that change in `from` to `to`. Here the message goes through JSON, as it would
 * through a server; with a server, send `message` and call `apply` where it arrives.
 */
export function connect(
  from: Drawing,
  to: Drawing,
  sent: (shapes: ShapeChanges) => void = () => {},
): void {
  from.addEventListener("change", (event) => {
    // A change that `apply` wrote came from the other side: sending it back would echo it
    if (event.applied || Object.keys(event.shapes).length === 0) return;
    const message = JSON.stringify(event.shapes);
    to.apply(JSON.parse(message));
    sent(event.shapes);
  });
}
