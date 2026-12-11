import { type Bounds, commandsBounds } from "./bounds.ts";
import {
  appendCommand,
  type Command,
  endPoint,
  serializeCommands,
  transformCommands,
} from "./commands.ts";
import { fromDOMMatrix2DInit } from "./matrix.ts";
import { parsePathData } from "./parse.ts";

export interface PathDataOptions {
  /** Number of decimal places in the output (0 to 20, default 3). Recorded values are not rounded; rounding happens when writing out */
  precision?: number;
}

export const DEFAULT_PRECISION = 3;

type Point2DInit = { x?: number; y?: number };

const TAU = Math.PI * 2;

/** An error equivalent to the browser's `DOMException("IndexSizeError")` (core does not depend on the DOM). */
function indexSizeError(message: string): RangeError {
  const e = new RangeError(message);
  e.name = "IndexSizeError";
  return e;
}

const allFinite = (...v: number[]) => v.every(Number.isFinite);

function checkPrecision(p: number): number {
  if (!Number.isInteger(p) || p < 0 || p > 20)
    throw new RangeError("precision must be an integer from 0 to 20");
  return p;
}

/**
 * A recorder with the same shape as `Path2D`. It records via the same methods, and unlike `Path2D`, its contents can be read back.
 * `d` (SVG path data) is the source of truth; canvas-specific commands that get recorded are converted to SVG commands (M L Q C A Z, absolute coordinates) and stored.
 * Recording the same operations always yields the same string.
 */
export class PathData {
  readonly precision: number;
  #commands: Command[] = [];
  #cx = 0;
  #cy = 0;
  #sx = 0;
  #sy = 0;

  /** Creates one from nothing, from `d`, or from another `PathData` (a copy). On a grammar error in `d`, keeps everything before it, same as the browser's Path2D. */
  constructor(src?: string | PathData, options: PathDataOptions = {}) {
    this.precision = checkPrecision(
      options.precision ?? (src instanceof PathData ? src.precision : DEFAULT_PRECISION),
    );
    if (src instanceof PathData) {
      for (const c of src.#commands) this.#push(c);
    } else if (typeof src === "string") {
      for (const c of parsePathData(src).commands) this.#push(c);
    } else if (src !== undefined) {
      throw new TypeError("PathData argument must be d (a string) or a PathData");
    }
  }

  /** Parses `d` strictly. Throws SyntaxError if it violates the grammar (the constructor keeps everything before the error and continues). */
  static parse(d: string, options?: PathDataOptions): PathData {
    const { error } = parsePathData(d);
    if (error) throw new SyntaxError(`path data, at character ${error.index}: ${error.message}`);
    return new PathData(d, options);
  }

  // ---- Internal: append commands and track the current point ----
  #push(cmd: Command): void {
    appendCommand(this.#commands, cmd);
    if (cmd[0] === "M") {
      [this.#cx, this.#cy] = [cmd[1], cmd[2]];
      [this.#sx, this.#sy] = [this.#cx, this.#cy];
    } else if (cmd[0] === "Z") {
      [this.#cx, this.#cy] = [this.#sx, this.#sy];
    } else {
      [this.#cx, this.#cy] = endPoint(cmd) as [number, number];
    }
  }

  /** If there is no subpath, starts one at (x, y) (the spec's "ensure there is a subpath") */
  #ensure(x: number, y: number): void {
    if (this.#commands.length === 0) this.#push(["M", x, y]);
  }

  // ---- CanvasPath ----
  moveTo(x: number, y: number): void {
    if (!allFinite(x, y)) return;
    this.#push(["M", x, y]);
  }

  lineTo(x: number, y: number): void {
    if (!allFinite(x, y)) return;
    if (this.#commands.length === 0) this.#push(["M", x, y]);
    else this.#push(["L", x, y]);
  }

  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void {
    if (!allFinite(cpx, cpy, x, y)) return;
    this.#ensure(cpx, cpy);
    this.#push(["Q", cpx, cpy, x, y]);
  }

  bezierCurveTo(
    cp1x: number,
    cp1y: number,
    cp2x: number,
    cp2y: number,
    x: number,
    y: number,
  ): void {
    if (!allFinite(cp1x, cp1y, cp2x, cp2y, x, y)) return;
    this.#ensure(cp1x, cp1y);
    this.#push(["C", cp1x, cp1y, cp2x, cp2y, x, y]);
  }

  closePath(): void {
    this.#push(["Z"]);
  }

  rect(x: number, y: number, w: number, h: number): void {
    if (!allFinite(x, y, w, h)) return;
    this.#push(["M", x, y]);
    this.#push(["L", x + w, y]);
    this.#push(["L", x + w, y + h]);
    this.#push(["L", x, y + h]);
    this.#push(["Z"]); // The current point returns to (x, y) (per spec, the new subpath starts at (x, y))
  }

  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    counterclockwise = false,
  ): void {
    this.ellipse(x, y, radius, radius, 0, startAngle, endAngle, counterclockwise);
  }

  /**
   * Follows the HTML ellipse method steps: connects to the start point with a straight line (or starts there if there is no subpath).
   * If the sweep is 2π or more, it is a full circle (exactly 2π); otherwise it is normalized to 0 to 2π.
   * An SVG `A` cannot make a full turn in one command, so if the sweep exceeds π it is split into two.
   */
  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation: number,
    startAngle: number,
    endAngle: number,
    counterclockwise = false,
  ): void {
    if (!allFinite(x, y, radiusX, radiusY, rotation, startAngle, endAngle)) return;
    if (radiusX < 0 || radiusY < 0) throw indexSizeError("radius must not be negative");
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const point = (t: number): [number, number] => {
      const px = radiusX * Math.cos(t);
      const py = radiusY * Math.sin(t);
      return [x + px * cos - py * sin, y + px * sin + py * cos];
    };
    const [sx, sy] = point(startAngle);
    this.lineTo(sx, sy);
    if (radiusX === 0 || radiusY === 0) {
      // A degenerate ellipse is a point or a line segment. Connect to the endpoint with a straight line
      const [ex, ey] = point(endAngle);
      if (ex !== sx || ey !== sy) this.lineTo(ex, ey);
      return;
    }
    let sweep = counterclockwise ? startAngle - endAngle : endAngle - startAngle;
    if (sweep >= TAU) sweep = TAU;
    else if (sweep !== 0) {
      // A specification that turns the opposite way by an integer multiple of 2π (e.g. arc(0, 2π, ccw)) becomes a full circle in browsers
      sweep = ((sweep % TAU) + TAU) % TAU || TAU;
    }
    if (sweep === 0) return;
    const dir = counterclockwise ? -1 : 1;
    const pieces = sweep > Math.PI ? 2 : 1;
    for (let i = 1; i <= pieces; i++) {
      const [px, py] = point(startAngle + (dir * sweep * i) / pieces);
      this.#push([
        "A",
        radiusX,
        radiusY,
        (rotation * 180) / Math.PI,
        0,
        counterclockwise ? 0 : 1,
        px,
        py,
      ]);
    }
  }

  /** Tangent arc. Becomes `L` (to the tangent point) and `A` (the arc). A straight line to (x1, y1) if collinear, the radius is 0, or the points coincide. */
  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void {
    if (!allFinite(x1, y1, x2, y2, radius)) return;
    if (radius < 0) throw indexSizeError("radius must not be negative");
    this.#ensure(x1, y1);
    const x0 = this.#cx;
    const y0 = this.#cy;
    const l1 = Math.hypot(x0 - x1, y0 - y1);
    const l2 = Math.hypot(x2 - x1, y2 - y1);
    if (l1 === 0 || l2 === 0 || radius === 0) {
      this.lineTo(x1, y1);
      return;
    }
    const u1x = (x0 - x1) / l1;
    const u1y = (y0 - y1) / l1;
    const u2x = (x2 - x1) / l2;
    const u2y = (y2 - y1) / l2;
    const cross = u1x * u2y - u1y * u2x;
    const dot = u1x * u2x + u1y * u2y;
    if (Math.abs(cross) < 1e-12) {
      this.lineTo(x1, y1); // collinear (including a doubling back)
      return;
    }
    const t = (radius * (1 + dot)) / Math.abs(cross); // r / tan(θ/2)
    this.lineTo(x1 + u1x * t, y1 + u1y * t);
    // If p0→p1→p2 turns right on screen (cross < 0), the direction is positive (sweep = 1)
    this.#push(["A", radius, radius, 0, 0, cross < 0 ? 1 : 0, x1 + u2x * t, y1 + u2y * t]);
  }

  /**
   * Follows the HTML roundRect steps. radii is a number, {x, y}, or a sequence of 1 to 4 of those.
   * The corner radii start with the (x, y) side as the top-left. If the width or height is negative, it is mirrored in that direction.
   * If the sum of the radii along an edge exceeds the edge length, everything is scaled down.
   */
  roundRect(
    x: number,
    y: number,
    w: number,
    h: number,
    radii: number | { x?: number; y?: number } | Iterable<number | { x?: number; y?: number }> = 0,
  ): void {
    if (!allFinite(x, y, w, h)) return;
    const list = typeof radii === "number" || !isIterable(radii) ? [radii] : [...radii];
    if (list.length < 1 || list.length > 4) throw new RangeError("radii must have 1 to 4 entries");
    const pts = list.map((r) => {
      const p = typeof r === "number" ? { x: r, y: r } : { x: r.x ?? 0, y: r.y ?? 0 };
      return p;
    });
    for (const p of pts) {
      if (!allFinite(p.x, p.y)) return;
      if (p.x < 0 || p.y < 0) throw new RangeError("radii must not be negative");
    }
    const at = (i: number) => ({ ...(pts[i] as { x: number; y: number }) });
    // top-left, top-right, bottom-right, bottom-left (same expansion as CSS border-radius)
    const [ul, ur, br, bl] =
      pts.length === 1
        ? [at(0), at(0), at(0), at(0)]
        : pts.length === 2
          ? [at(0), at(1), at(0), at(1)]
          : pts.length === 3
            ? [at(0), at(1), at(2), at(1)]
            : [at(0), at(1), at(2), at(3)];
    const corners = [ul, ur, br, bl] as { x: number; y: number }[];
    const aw = Math.abs(w);
    const ah = Math.abs(h);
    let scale = 1;
    for (const [sum, len] of [
      [ul.x + ur.x, aw],
      [ur.y + br.y, ah],
      [br.x + bl.x, aw],
      [ul.y + bl.y, ah],
    ] as const) {
      if (sum > 0) scale = Math.min(scale, len / sum);
    }
    if (scale < 1) {
      for (const c of corners) {
        c.x *= scale;
        c.y *= scale;
      }
    }
    const sx = w < 0 ? -1 : 1;
    const sy = h < 0 ? -1 : 1;
    const sw = sx * sy > 0 ? 1 : 0; // when mirrored, the sweep direction is reversed
    this.#push(["M", x + sx * ul.x, y]);
    this.lineTo(x + w - sx * ur.x, y);
    if (ur.x || ur.y) this.#push(["A", ur.x, ur.y, 0, 0, sw, x + w, y + sy * ur.y]);
    this.lineTo(x + w, y + h - sy * br.y);
    if (br.x || br.y) this.#push(["A", br.x, br.y, 0, 0, sw, x + w - sx * br.x, y + h]);
    this.lineTo(x + sx * bl.x, y + h);
    if (bl.x || bl.y) this.#push(["A", bl.x, bl.y, 0, 0, sw, x, y + h - sy * bl.y]);
    if (ul.x || ul.y) {
      this.lineTo(x, y + sy * ul.y);
      this.#push(["A", ul.x, ul.y, 0, 0, sw, x + sx * ul.x, y]);
    }
    this.#push(["Z"]);
    if (this.#cx !== x || this.#cy !== y) this.#push(["M", x, y]); // the new subpath starts at (x, y)
  }

  /**
   * Appends another `PathData` (with an optional transform). A `Path2D` cannot be accepted because its contents cannot be read.
   * The first command of what is appended is `M`, so it starts as a new subpath.
   */
  addPath(
    path: PathData,
    transform?: {
      a?: number;
      b?: number;
      c?: number;
      d?: number;
      e?: number;
      f?: number;
      m11?: number;
      m12?: number;
      m21?: number;
      m22?: number;
      m41?: number;
      m42?: number;
    },
  ): void {
    if (!(path instanceof PathData)) {
      throw new TypeError("addPath accepts only a PathData (a Path2D cannot be read)");
    }
    const m = transform === undefined ? null : fromDOMMatrix2DInit(transform);
    if (m && !m.every(Number.isFinite)) return;
    const src = path.#commands.slice(); // copy first, in case the path is appended to itself
    for (const c of m ? transformCommands(src, m) : src) this.#push(c);
  }

  // ---- Reading ----
  /** The normalized command list (absolute M L Q C A Z). Values before rounding. */
  get commands(): readonly Command[] {
    return this.#commands;
  }

  /** `d` (SVG path data). Values are rounded to `precision` (number of decimal places). */
  toString(precision: number = this.precision): string {
    return serializeCommands(this.#commands, checkPrecision(precision));
  }

  /** When serialized to JSON, the `d` string (goes straight into the Scene's `PathShape.d`). */
  toJSON(): string {
    return this.toString();
  }

  /** The bounding box of the curve itself (control points excluded). null if there are no drawing commands. */
  bounds(): Bounds | null {
    return commandsBounds(this.#commands);
  }
}

function isIterable(v: unknown): v is Iterable<number | Point2DInit> {
  return typeof v === "object" && v !== null && Symbol.iterator in v;
}
