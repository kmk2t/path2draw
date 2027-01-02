import { bytesOf } from "./from-text.ts";

/** The code of a module. It throws on a page that cannot run one */
export type Code = () => WebAssembly.Module;

const CANNOT_RUN =
  "path2draw needs WebAssembly, which this page cannot run. With a Content Security Policy, its script-src needs 'wasm-unsafe-eval'";

/**
 * Compiles beside the work of the page, from the import on. A drawing that starts before it is done
 * does not wait for it, and one that cannot start tells why: an import never fails
 */
export function codeOf(text: string): Code {
  let code: WebAssembly.Module | undefined;
  const bytes = bytesOf(text);
  const compileEarly = async (): Promise<void> => {
    try {
      const compiled = await WebAssembly.compile(bytes);
      code ??= compiled;
    } catch {}
  };
  void compileEarly();
  return () => {
    try {
      code ??= new WebAssembly.Module(bytes);
    } catch (cause) {
      throw new Error(CANNOT_RUN, { cause });
    }
    return code;
  };
}
