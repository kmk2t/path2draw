/**
 * The work of a speed test, which the reference work has to be like, or a slow machine is not slow by the same ratio:
 * `shapes` walks a few thousand shapes (lists, Set and WeakMap lookups, bounding boxes), cuts and copies arrays, and
 * asks the canvas whether a point is on a path; `dom` makes, changes and lays out the rows of a list.
 */
export type WorkKind = "shapes" | "dom";

type BrowserName = "chromium" | "webkit" | "firefox";

const REFERENCE_MS_ON_DEV_MACHINE: Record<WorkKind, Partial<Record<BrowserName, number>>> = {
  shapes: { chromium: 8.5, webkit: 12 },
  dom: { chromium: 11, webkit: 14, firefox: 14 },
};
const REFERENCE_RUNS = 5;

function browserName(): BrowserName {
  const agent = navigator.userAgent;
  if (agent.includes("Firefox")) return "firefox";
  return agent.includes("Chrome") ? "chromium" : "webkit";
}

const keptFromBeingDroppedAsUnused: unknown[] = [];

interface ReferenceShape {
  id: string;
  hidden?: boolean;
  points: number[];
  box: { minX: number; minY: number; maxX: number; maxY: number };
}

let shapesById: Record<string, ReferenceShape> | undefined;
const inverses = new WeakMap<ReferenceShape, number[]>();

function referenceShapes(): Record<string, ReferenceShape> {
  if (shapesById) return shapesById;
  shapesById = {};
  for (let i = 0; i < 2000; i++) {
    const x = (i % 50) * 8;
    const y = Math.floor(i / 50) * 10;
    const shape: ReferenceShape = {
      id: `s${i}`,
      points: [x, y, x + 6, y + 3, x + 2, y + 7],
      box: { minX: x, minY: y, maxX: x + 6, maxY: y + 7 },
    };
    shapesById[shape.id] = shape;
    inverses.set(shape, [1, 0, 0, 1, 0, 0]);
  }
  return shapesById;
}

function walkShapes(moves: number): number {
  const shapes = referenceShapes();
  let near = 0;
  for (let move = 1; move <= moves; move++) {
    const list = Object.values(shapes).filter((shape) => !shape.hidden);
    const done = new Set<string>();
    for (let step = 1; step <= 2; step++) {
      const x = move * 4 + step * 2;
      const y = move * 3 + step;
      for (const shape of list) {
        if (done.has(shape.id)) continue;
        const [a, b, c, d, e, f] = inverses.get(shape) as [
          number,
          number,
          number,
          number,
          number,
          number,
        ];
        const lx = a * x + c * y + e;
        const ly = b * x + d * y + f;
        const { box } = shape;
        if (lx < box.minX - 5 || lx > box.maxX + 5 || ly < box.minY - 5 || ly > box.maxY + 5) {
          continue;
        }
        near++;
        done.add(shape.id);
      }
    }
  }
  return near;
}

function cutLines(lines: number): number {
  let total = 0;
  for (let n = 0; n < lines; n++) {
    let chain: number[][] = [];
    for (let i = 0; i < 300; i++) chain.push([i, i * 2, i + 1, i * 2 + 2]);
    for (let cut = 10; cut < 300; cut += 29) {
      const [x, y, toX, toY] = chain[cut] as [number, number, number, number];
      chain = chain.slice(0, cut).concat([[x, y, toX - 0.5, toY]], chain.slice(cut + 1));
    }
    const line: number[] = [];
    for (const seg of chain) line.push(Math.round(seg[2] as number), Math.round(seg[3] as number));
    const patches = chain
      .slice(0, 40)
      .map((seg, i) => ({ op: "put", shape: { id: `p${i}`, points: seg.slice(), z: `${i}` } }));
    total += line.length + patches.length;
  }
  return total;
}

let hitCtx: CanvasRenderingContext2D | undefined;
let hitPaths: Path2D[] | undefined;

function hitPaths2d(rounds: number): number {
  hitCtx ??= document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
  if (!hitPaths) {
    hitPaths = [];
    for (let k = 0; k < 20; k++) {
      const path = new Path2D();
      path.moveTo(k * 10, 0);
      for (let i = 1; i < 100; i++) path.lineTo(k * 10 + ((i * 53) % 400), (i * 31) % 300);
      hitPaths.push(path);
    }
  }
  let hits = 0;
  for (let round = 0; round < rounds; round++) {
    for (const path of hitPaths) {
      hitCtx.save();
      hitCtx.setTransform(1, 0, 0, 1, 0, 0);
      hitCtx.lineWidth = 12;
      hitCtx.lineCap = "round";
      hitCtx.lineJoin = "round";
      if (hitCtx.isPointInStroke(path, 1000 + round, 1000)) hits++;
      hitCtx.restore();
    }
  }
  return hits;
}

function shapesWork(): number {
  return walkShapes(12) + cutLines(400) + hitPaths2d(20);
}

function boxLaidOutApartFromTheRestOfThePage(): HTMLElement {
  const box = document.createElement("div");
  box.style.cssText = "position: absolute; width: 300px; height: 300px; contain: strict";
  document.body.append(box);
  return box;
}

function domWork(): number {
  const host = boxLaidOutApartFromTheRestOfThePage();
  for (let round = 0; round < 20; round++) {
    const rows: HTMLElement[] = [];
    for (let i = 0; i < 60; i++) {
      const row = document.createElement("div");
      row.className = "reference-row";
      row.style.color = `rgb(${i}, ${round * 40}, 90)`;
      row.textContent = `Shape ${i}`;
      row.append(document.createElement("span"));
      rows.push(row);
    }
    host.replaceChildren(...rows);
    rows.reverse();
    host.replaceChildren(...rows);
    host.getBoundingClientRect();
  }
  const count = host.childElementCount;
  host.remove();
  return count;
}

const work: Record<WorkKind, () => number> = { shapes: shapesWork, dom: domWork };

function minMsOf(runs: number, fn: () => unknown): number {
  let best = Infinity;
  for (let run = 0; run < runs; run++) {
    const started = performance.now();
    keptFromBeingDroppedAsUnused[0] = fn();
    best = Math.min(best, performance.now() - started);
  }
  return best;
}

export interface Machine {
  /** The time the reference work takes here, now, in ms: on the development machine, the number of REFERENCE_MS_ON_DEV_MACHINE */
  referenceMs: number;
  /** How many times slower than the development machine this one is now (1 at the fastest) */
  slowness: number;
}

/** Times the reference work of `kind` (after one run to warm it up). */
export function machineNow(kind: WorkKind): Machine {
  const onDevMachine = REFERENCE_MS_ON_DEV_MACHINE[kind][browserName()];
  if (onDevMachine === undefined) {
    throw new Error(
      `testing/speed.ts has no time of the "${kind}" reference work in ${browserName()}: read "reference" in the log of this test on the development machine and add it`,
    );
  }
  work[kind]();
  const referenceMs = minMsOf(REFERENCE_RUNS, work[kind]);
  return { referenceMs, slowness: Math.max(1, referenceMs / onDevMachine) };
}

/** For the log: the reference time is there to set REFERENCE_MS_ON_DEV_MACHINE from. */
export function describeMachine({ referenceMs, slowness }: Machine): string {
  return `a machine ${slowness.toFixed(2)} times slower than the development machine (reference ${referenceMs.toFixed(1)}ms)`;
}

export interface Spread {
  median: number;
  p95: number;
}

/** The median and the 95th percentile (not the maximum: one sample in a hundred can be stalled by something else) */
function spreadOf(times: readonly number[]): Spread {
  const sorted = [...times].sort((a, b) => a - b);
  return {
    median: sorted[Math.floor(sorted.length / 2)] as number,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1] as number,
  };
}

/** The limits a round has to be within, in ms on the development machine; one that is left out is not judged. */
export interface RoundLimits {
  median?: number;
  p95?: number;
}

/**
 * A move of a tool over a large drawing, in ms on the development machine. The 95th percentile has to fit in a frame
 * (16 ms): that is the promise, and it is the number a stall on a busy runner moves, so it is not tightened.
 * The median is what catches slow code, which is slow on every move: a move takes 0.6 to 1.0 ms (up to 1.6 ms on a
 * CI runner, as on the development machine), and 4 to 7.5 ms without one of the speed-ups (the bounding boxes of
 * `hit.test`, hit-testing a line only until its first touch).
 */
export const MOVE_LIMITS = { median: 3, p95: 16 } as const;

/**
 * An update of a list of 100 rows after one change, in ms on the development machine. It has to fit in a frame (16 ms);
 * the limit is lower, to catch slow code: an update takes 0.4 ms, and 6 ms when each row is laid out again (its text
 * set, and its height read, on every change).
 */
export const ROWS_UPDATE_LIMITS = { median: 3 } as const;

function meanOf(a: Machine, b: Machine): Machine {
  return {
    referenceMs: (a.referenceMs + b.referenceMs) / 2,
    slowness: (a.slowness + b.slowness) / 2,
  };
}

export interface Rounds extends Spread {
  /** What to log: the times as measured, and how slow the machine was */
  report: string;
}

/**
 * Runs `round` (it returns the time of each of its samples, in ms) up to `rounds` times, and returns the best median
 * and the best 95th percentile of the rounds, as they would be on the development machine: divided by how slow this
 * machine was around that round (the mean of just before and just after it). It stops at the first round within
 * `limits`. One slow round (the runner was busy) does not fail a test; code that is slow is slow in every round.
 */
export function bestOfRounds(
  kind: WorkKind,
  rounds: number,
  limits: RoundLimits,
  round: () => readonly number[],
): Rounds {
  const best: Spread = { median: Infinity, p95: Infinity };
  const measured: string[] = [];
  let before = machineNow(kind);
  for (let i = 0; i < rounds; i++) {
    const spread = spreadOf(round());
    const after = machineNow(kind);
    const machine = meanOf(before, after);
    before = after;
    best.median = Math.min(best.median, spread.median / machine.slowness);
    best.p95 = Math.min(best.p95, spread.p95 / machine.slowness);
    measured.push(
      `median ${spread.median.toFixed(2)}ms, p95 ${spread.p95.toFixed(2)}ms on ${describeMachine(machine)}`,
    );
    if (best.median < (limits.median ?? Infinity) && best.p95 < (limits.p95 ?? Infinity)) break;
  }
  return {
    ...best,
    report: `median ${best.median.toFixed(2)}ms, p95 ${best.p95.toFixed(2)}ms as on the development machine (measured: ${measured.join("; ")})`,
  };
}
