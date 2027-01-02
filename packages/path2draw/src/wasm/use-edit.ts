import { codeOf } from "./code.ts";
import TEXT from "./edit-bytes.ts";
import { usePart } from "./module.ts";

// A bundler leaves it out of a page that has none of the tools that call `useEdit`
const code = /* @__PURE__ */ codeOf(TEXT);

/** For what calls `arranger`, `frames` and the points of a path: every drawing has them from then on */
export const useEdit = (): void => usePart(code);
