export function pickBrowsers<T extends { browser: string }>(instances: T[]): T[] {
  const only = process.env.PATH2DRAW_BROWSERS;
  if (!only) return instances;
  const names = only.split(",");
  return instances.filter((i) => names.includes(i.browser));
}
