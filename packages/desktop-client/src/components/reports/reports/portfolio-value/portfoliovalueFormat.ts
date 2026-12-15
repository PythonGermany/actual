/** A signed percentage with one decimal, e.g. "+12.3%". */
export function formatPercent(ratio: number): string {
  const value = (ratio * 100).toLocaleString(undefined, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return ratio > 0 ? `+${value}%` : `${value}%`;
}

/** Formats a share count with up to four decimals. */
export function formatShares(qty: number): string {
  return qty.toLocaleString(undefined, { maximumFractionDigits: 4 });
}
