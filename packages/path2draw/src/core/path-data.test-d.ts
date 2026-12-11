// Type-only check (never run). The core itself does not depend on DOM types, but
// this verifies that PathData can stand in for a real CanvasPath / Path2D wherever one is required.
import { PathData } from "./path-data.ts";

declare const ctx: CanvasRenderingContext2D;
declare const matrix: DOMMatrix;

const p = new PathData();

// Satisfies CanvasPath (equivalent to implements)
const asCanvasPath: CanvasPath = p;

// Places where a Path2D is required (arguments and variables)
const asPath2D: Path2D = p;
function takesPath2D(_: Path2D): void {}
takesPath2D(p);
ctx.fill(p);
ctx.stroke(p);
ctx.clip(p);
ctx.isPointInPath(p, 0, 0);
ctx.isPointInStroke(p, 0, 0);

// PathData can be passed to Path2D's addPath, and a DOMMatrix to PathData's addPath
new Path2D().addPath(p, matrix);
p.addPath(new PathData("M0 0L1 1"), matrix);

export { asCanvasPath, asPath2D };
