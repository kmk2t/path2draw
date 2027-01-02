import TEXT from "./bytes.ts";
import { codeOf } from "./code.ts";
import { DrawingModule } from "./module.ts";

const code = /* @__PURE__ */ codeOf(TEXT);

/** Each drawing has a module of its own, made from the same code */
export const newModule = (): DrawingModule => new DrawingModule(code());

/** One module for what is asked of no drawing, such as `shapeAt` */
let shared: DrawingModule | undefined;

/**
 * What `work` gives with the module for what is asked of no drawing. When that stops halfway, the
 * next time there is a new one.
 */
export function withoutDrawing<T>(work: (module: DrawingModule) => T): T {
  try {
    shared ??= newModule();
    return work(shared);
  } catch (error) {
    shared = undefined;
    throw error;
  }
}
