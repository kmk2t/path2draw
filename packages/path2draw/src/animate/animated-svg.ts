import { toolEnvOf } from "../pointer/internals.ts";
import type { Drawing, ToAnimatedSVGOptions } from "../publicInterface.ts";
import { useMotion } from "../wasm/use-motion.ts";
import { checkDrawing } from "./check-drawing.ts";

export function animatedSVGOf(drawing: Drawing, options: ToAnimatedSVGOptions = {}): string {
  const { loop = false, ...rest } = options;
  if (typeof loop !== "boolean") throw new TypeError("toAnimatedSVG: loop: pass true or false");
  useMotion();
  return toolEnvOf(drawing)?.animatedSVG(rest, loop) ?? drawing.toSVG(rest);
}

export function toAnimatedSVG(drawing: Drawing, options?: ToAnimatedSVGOptions): string {
  checkDrawing("toAnimatedSVG", drawing);
  return animatedSVGOf(drawing, options);
}
