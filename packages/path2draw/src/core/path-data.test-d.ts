// Type-only check (never run). The core itself does not depend on DOM types, but
// this verifies that PathData can stand in for a real CanvasPath.
import { PathData } from "./path-data.ts";

// Satisfies CanvasPath (equivalent to implements)
const asCanvasPath: CanvasPath = new PathData();

export { asCanvasPath };
