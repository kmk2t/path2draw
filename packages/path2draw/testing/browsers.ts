// Narrow down the browsers run locally (e.g. PATH2DRAW_BROWSERS=chromium bun run test:browser). All of them if unset.
export function pickBrowsers<T extends { browser: string }>(instances: T[]): T[] {
  const only = process.env.PATH2DRAW_BROWSERS;
  if (!only) return instances;
  const names = only.split(",");
  return instances.filter((i) => names.includes(i.browser));
}
