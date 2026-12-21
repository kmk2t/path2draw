export const TEXT_FAMILIES = ["sans-serif", "serif", "monospace"] as const;

export const isTextFamily = (family: unknown): family is (typeof TEXT_FAMILIES)[number] =>
  TEXT_FAMILIES.includes(family as (typeof TEXT_FAMILIES)[number]);

export const textLines = (value: string): string[] => value.split(/\r\n?|\n/);

export const lineHeightOf = (size: number): number => {
  const LINE_HEIGHT_IN_TENTHS_OF_SIZE = 12;
  return (size * LINE_HEIGHT_IN_TENTHS_OF_SIZE) / 10;
};

export const baselineOf = (i: number, size: number): number => {
  const LINE_HEIGHT_IN_TENTHS_OF_SIZE = 12;
  const BASELINE_IN_TENTHS_OF_SIZE = 9.5;
  return (size * (LINE_HEIGHT_IN_TENTHS_OF_SIZE * i + BASELINE_IN_TENTHS_OF_SIZE)) / 10;
};
