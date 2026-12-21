const LINE_HEIGHT_IN_TENTHS_OF_SIZE = 12;

export const textLines = (value: string): string[] => value.split(/\r\n?|\n/);

export const lineHeightOf = (size: number): number => (size * LINE_HEIGHT_IN_TENTHS_OF_SIZE) / 10;

export const baselineOf = (i: number, size: number): number => {
  const BASELINE_IN_TENTHS_OF_SIZE = 9.5;
  return (size * (LINE_HEIGHT_IN_TENTHS_OF_SIZE * i + BASELINE_IN_TENTHS_OF_SIZE)) / 10;
};
