import type { Late } from "../pointer/late-tool.ts";

export type Rest = typeof import("./rest.ts");

let loaded: Rest | undefined;
let loading: Promise<Rest> | undefined;

/** The rest of the app (`rest.ts`): one for every app of the page. */
export const rest: Late<Rest> = {
  now: () => loaded,
  load() {
    loading ??= import("./rest.ts").then(
      (code) => {
        loaded = code;
        return code;
      },
      (error: unknown) => {
        loading = undefined;
        throw error;
      },
    );
    return loading;
  },
};

const AT_THE_LATEST_MS = 1000;
const SAFARI_HAS_NO_IDLE_CALLBACK_MS = 50;

/** Calls `then` when the page has nothing else to do, after it has shown what is there now. Returns a function that calls it off. */
export function whenIdle(then: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(then, { timeout: AT_THE_LATEST_MS });
    return () => cancelIdleCallback(id);
  }
  const timer = setTimeout(then, SAFARI_HAS_NO_IDLE_CALLBACK_MS);
  return () => clearTimeout(timer);
}

/**
 * Keeps a press of the button from doing anything before `isReady`: the button is busy while
 * `load` runs, and is pressed again after it. The press is dropped when `load` fails, when the
 * button cannot be pressed any more, and when something else was pressed in the meantime.
 */
export function pressWhenReady(
  button: HTMLButtonElement,
  isReady: () => boolean,
  load: () => Promise<boolean>,
): void {
  button.addEventListener(
    "click",
    async (event) => {
      if (isReady()) return;
      // Also keeps `commandfor` of the button from opening the panel
      event.preventDefault();
      event.stopImmediatePropagation();
      if (button.ariaBusy) return;
      button.setAttribute("aria-busy", "true");
      let isWanted = true;
      const pressElsewhere = () => {
        isWanted = false;
      };
      addEventListener("pointerdown", pressElsewhere, { capture: true });
      const isThere = await load();
      removeEventListener("pointerdown", pressElsewhere, { capture: true });
      button.removeAttribute("aria-busy");
      if (isThere && isWanted && button.isConnected && !button.closest("[inert]")) button.click();
    },
    { capture: true },
  );
}
