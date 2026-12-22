/**
 * Drawings of squares that can be pressed without a browser: a canvas whose presses reach the tool
 * as in `draw`, and a hit test that finds the squares.
 */
import { vi } from "vitest";
import { fakeCanvas } from "./canvas.ts";

const SIZE = 30;

export interface Square {
  id: string;
  d: string;
  style: { fillStyle: string };
  transform: readonly [number, number, number, number, number, number];
  groups?: readonly string[];
  hidden?: boolean;
  locked?: boolean;
}

/** A filled square of 30 × 30 with its left edge at `x`, in the groups of a path such as `"body/eye"`. */
export const square = (
  id: string,
  x: number,
  groups = "",
  more: Pick<Square, "hidden" | "locked"> = {},
): Square => ({
  id,
  d: `M0 0H${SIZE}V${SIZE}H0Z`,
  style: { fillStyle: "#123" },
  transform: [1, 0, 0, 1, x, 0],
  ...(groups && { groups: groups.split("/") }),
  ...more,
});

/** A canvas of 800 × 600 for `draw`, where a press finds the {@link square}s that are moved or scaled, not turned. */
export function canvasForSquares(): HTMLCanvasElement {
  const canvas = fakeCanvas();
  vi.stubGlobal("Path2D", class {});
  vi.stubGlobal(
    "DOMPoint",
    class {
      readonly x: number;
      readonly y: number;
      constructor(x = 0, y = 0) {
        this.x = x;
        this.y = y;
      }
    },
  );
  vi.stubGlobal(
    "OffscreenCanvas",
    class {
      getContext() {
        let [a, d, e, f] = [1, 1, 0, 0];
        return {
          save() {},
          restore() {},
          setLineDash() {},
          isPointInStroke: () => false,
          setTransform(...m: [number, number, number, number, number, number]) {
            [a, d, e, f] = [m[0], m[3], m[4], m[5]];
          },
          isPointInPath(_path: unknown, x: number, y: number) {
            const [inX, inY] = [(x - e) / a, (y - f) / d];
            return inX >= 0 && inX <= SIZE && inY >= 0 && inY <= SIZE;
          },
        };
      }
    },
  );
  return canvas;
}

type Point = readonly [x: number, y: number];
type Keys = { shiftKey?: boolean };

/** A mouse on the canvas. A press comes long after the one before it, but for the second of `twice`. */
export function mouseOn(canvas: HTMLCanvasElement) {
  let now = 0;
  const fire = (type: string, [x, y]: Point, keys: Keys = {}): void => {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      ...{ pointerId: 1, isPrimary: true, pointerType: "mouse", button: 0, pressure: 0.5 },
      ...{ clientX: x, clientY: y, shiftKey: false, ...keys },
    });
    Object.defineProperty(event, "timeStamp", { value: now });
    canvas.dispatchEvent(event);
  };
  const down = (at: Point, keys?: Keys): void => {
    now += 5000;
    fire("pointerdown", at, keys);
  };
  const press = (x: number, y = 5, keys?: Keys): void => {
    down([x, y], keys);
    fire("pointerup", [x, y], keys);
  };
  const again = (x: number, y = 5): void => {
    now += 100;
    fire("pointerdown", [x, y]);
    fire("pointerup", [x, y]);
  };
  return {
    press,
    /** Soon after the last press. */
    again,
    twice(x: number, y = 5): void {
      press(x, y);
      again(x, y);
    },
    /** Presses at `from` and moves to `to`, without a release. */
    hold(from: Point, to: Point, keys?: Keys): void {
      down(from, keys);
      fire("pointermove", to, keys);
    },
    release(at: Point, keys?: Keys): void {
      fire("pointerup", at, keys);
    },
    drag(from: Point, to: Point, keys?: Keys): void {
      down(from, keys);
      fire("pointermove", to, keys);
      fire("pointerup", to, keys);
    },
  };
}
