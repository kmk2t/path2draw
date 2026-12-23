import type { Point } from "../core/stroke.ts";
import type { Areas } from "./areas.ts";
import type { Ink, Pause } from "./ink.ts";

const UP = 0;
const STEP_X = [0, 1, 0, -1] as const;
const STEP_Y = [-1, 0, 1, 0] as const;
/** From a corner of the grid, the pixel to the right of the next edge (ink) and the one to its left */
const INK_X = [0, 0, -1, -1] as const;
const INK_Y = [-1, 0, 0, -1] as const;
const OTHER_X = [-1, 0, 0, -1] as const;
const OTHER_Y = [-1, -1, 0, 0] as const;

/**
 * The outlines of each area, by its number. An outline has the ink on its right, so a hole goes
 * around the other way than the outline it is in, and the nonzero fill leaves it empty. Its
 * points are where the level crosses the threshold between two pixels.
 */
export async function findOutlines(
  { level, threshold }: Ink,
  { label, pixels }: Areas,
  width: number,
  height: number,
  smallestHole: number,
  pause: Pause,
): Promise<Point[][][]> {
  const outlines: Point[][][] = pixels.map(() => []);
  const passed = new Uint8Array(width * height);
  const isIn = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;
  const isArea = (area: number, x: number, y: number) =>
    isIn(x, y) && label[y * width + x] === area;

  const follow = (startX: number, startY: number, area: number): Point[] => {
    const points: Point[] = [];
    let twiceArea = 0;
    let x = startX;
    let y = startY + 1;
    let direction = UP as 0 | 1 | 2 | 3;
    do {
      const inkX = x + INK_X[direction];
      const inkY = y + INK_Y[direction];
      const toX = OTHER_X[direction] - INK_X[direction];
      const toY = OTHER_Y[direction] - INK_Y[direction];
      const at = inkY * width + inkX;
      if (direction === UP) passed[at] = 1;
      let part = 0.5;
      if (isIn(inkX + toX, inkY + toY)) {
        const ink = level[at] as number;
        const other = level[at + toY * width + toX] as number;
        if (other < threshold) part = (ink - threshold) / (ink - other);
      }
      points.push({ x: inkX + 0.5 + toX * part, y: inkY + 0.5 + toY * part });
      twiceArea += x * STEP_Y[direction] - y * STEP_X[direction];
      x += STEP_X[direction];
      y += STEP_Y[direction];
      if (isArea(area, x + OTHER_X[direction], y + OTHER_Y[direction])) {
        direction = ((direction + 3) % 4) as typeof direction;
      } else if (!isArea(area, x + INK_X[direction], y + INK_Y[direction])) {
        direction = ((direction + 1) % 4) as typeof direction;
      }
    } while (x !== startX || y !== startY + 1 || direction !== UP);
    const isSmallHole = twiceArea < 0 && -twiceArea < smallestHole * 2;
    return isSmallHole ? [] : points;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0, at = y * width; x < width; x++, at++) {
      const area = label[at] as number;
      if (!area || passed[at] || (x && label[at - 1] === area)) continue;
      const points = follow(x, y, area);
      if (points.length) outlines[area]?.push(points);
    }
    await pause();
  }
  return outlines;
}
