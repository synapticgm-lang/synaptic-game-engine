/**
 * One shop / pack price label. GBP is the product display currency (John / UK).
 * Callers must not glue a second currency onto the result.
 */
export function formatCurrency(amount: number, currency: 'GBP' | 'USD' = 'GBP'): string {
  if (!Number.isFinite(amount)) return '';
  return new Intl.NumberFormat(currency === 'GBP' ? 'en-GB' : 'en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/** Prefer the single GBP catalog string when both GBP and USD labels are stored. */
export function shopCatalogPrice(gbp: string, usd?: string): string {
  void usd;
  return gbp;
}
