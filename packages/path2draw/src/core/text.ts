/** The lines of the value of a text shape: split at `\n`, `\r\n` and `\r`. */
export const textLines = (value: string): string[] => value.split(/\r\n?|\n/);

/**
 * The y of the baseline (alphabetic) of line `i` of a text of `size`, from the top of the shape:
 * a line is 1.2 × size high, and its baseline is 0.95 × size below its top. Written so that the
 * usual sizes give round numbers.
 */
export const baselineOf = (i: number, size: number): number => (size * (12 * i + 9.5)) / 10;
