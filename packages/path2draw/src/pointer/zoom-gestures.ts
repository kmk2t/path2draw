import type { ZoomGestures, ZoomGesturesOptions } from "../publicInterface.ts";
import { startResize } from "./two-finger-resize.ts";
import { zoomGesturesWith } from "./zoom.ts";

export type { ZoomGestures, ZoomGesturesOptions };

export function zoomGestures(options: ZoomGesturesOptions = {}): ZoomGestures {
  return zoomGesturesWith(options, () => startResize);
}
