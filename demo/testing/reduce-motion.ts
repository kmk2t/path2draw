import { defineBrowserCommand } from "@vitest/browser-playwright";

declare module "vitest/browser" {
  interface BrowserCommands {
    /** Sets `prefers-reduced-motion` for the CSS, which `reduceMotion` of `page.ts` cannot */
    reduceMotion(isOn: boolean): Promise<void>;
  }
}

export const reduceMotion = defineBrowserCommand<[isOn: boolean]>(({ page }, isOn) =>
  page.emulateMedia({ reducedMotion: isOn ? "reduce" : null }),
);
