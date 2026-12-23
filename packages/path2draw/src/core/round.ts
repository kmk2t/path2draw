const MOST_EXACT = 2 ** 40;
const NEAR_A_TIE = 1e-3;

export function roundTo(n: number, decimals: number): number {
  const scale = 10 ** decimals;
  // `+ 0` turns -0 into 0, as toFixed does
  const scaled = n * scale + 0;
  const fromTie = Math.abs(scaled - Math.floor(scaled) - 0.5);
  return Math.abs(scaled) < MOST_EXACT && fromTie > NEAR_A_TIE
    ? Math.round(scaled) / scale
    : Number(n.toFixed(decimals));
}
