import { codeOf } from "./code.ts";
import { usePart } from "./module.ts";
import TEXT from "./motion-bytes.ts";

// A bundler leaves it out of a page without `path2draw/animate`
const code = /* @__PURE__ */ codeOf(TEXT);

/** For what plays a drawing, or makes an SVG that moves: every drawing can from then on */
export const useMotion = (): void => usePart(code);
