/**
 * One item-basket and quote. Enquiry, purchase, and conversational memory share this.
 * Unknown prices stay unknown; they are never treated as 0.
 */

export type CommerceLine = {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number | null;
};

export type CommerceQuote = {
  lines: CommerceLine[];
  total: number | null;
  known: boolean;
  seller: string;
};

const LISTED: Array<{ id: string; name: string; unitPrice: number; match: RegExp }> = [
  { id: 'iron', name: 'iron', unitPrice: 4, match: /\biron\b/i },
  { id: 'coal', name: 'coal', unitPrice: 2, match: /\bcoal\b/i },
];

function namedBuyItems(action: string): string[] {
  return [...(action ?? '').matchAll(/\b(?:buy|purchase)\s+(?:the\s+)?([a-z][\w'-]+)/gi)]
    .map((row) => (row[1] ?? '').trim().toLowerCase())
    .filter(Boolean);
}

/** Basket named by a buy, price, or material enquiry. Order does not change the quote. */
export function quoteCommerceBasket(action: string, seller = ''): CommerceQuote {
  const text = action ?? '';
  const lines: CommerceLine[] = [];
  for (const row of LISTED) {
    if (!row.match.test(text)) continue;
    lines.push({ id: row.id, name: row.name, quantity: 1, unitPrice: row.unitPrice });
  }
  for (const name of namedBuyItems(text)) {
    if (lines.some((row) => row.name === name || row.id === name)) continue;
    const listed = LISTED.find((row) => row.id === name || row.name === name);
    lines.push({
      id: listed?.id ?? name,
      name: listed?.name ?? name,
      quantity: 1,
      unitPrice: listed?.unitPrice ?? null,
    });
  }
  const known = lines.length > 0 && lines.every((row) => row.unitPrice != null);
  const total = known ? lines.reduce((sum, row) => sum + (row.unitPrice ?? 0) * row.quantity, 0) : null;
  return { lines, total, known, seller: seller.trim() };
}

export function commerceQuoteSpeech(quote: CommerceQuote): string {
  if (!quote.lines.length) return '';
  if (!quote.known || quote.total == null) {
    const names = quote.lines.map((row) => row.name).join(' and ');
    return `No price is settled for ${names}`;
  }
  if (quote.lines.length === 1) {
    const row = quote.lines[0]!;
    return `${row.name[0]!.toUpperCase()}${row.name.slice(1)} costs ${row.unitPrice} coin`;
  }
  const parts = quote.lines.map((row) => `${row.name} costs ${row.unitPrice} coin`);
  return `${parts.join(' and ')}, ${quote.total} coin together`;
}

export function commerceBasketLabel(quote: CommerceQuote): string {
  return quote.lines.map((row) => row.name).join(' and ');
}
