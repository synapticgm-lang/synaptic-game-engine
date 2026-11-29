import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatCurrency, shopCatalogPrice } from './formatCurrency';

describe('formatCurrency (brief 35)', () => {
  it('formats one GBP amount without a second currency', () => {
    const label = formatCurrency(1.99);
    expect(label).toMatch(/£\s?1\.99|GBP\s?1\.99/);
    expect(label).not.toMatch(/\$/);
  });

  it('shopCatalogPrice keeps only the GBP string', () => {
    expect(shopCatalogPrice('£3.99', '$3.99')).toBe('£3.99');
  });

  it('CapacityPackShop uses formatCurrency once (no dual £ · $ glue)', () => {
    const src = readFileSync(resolve(__dirname, '../components/CapacityPackShop.tsx'), 'utf8');
    expect(src).toMatch(/formatCurrency\(/);
    expect(src).not.toMatch(/£\$\{pack\.priceGbp\.toFixed\(2\)\} · \$\$\{pack\.priceUsd\.toFixed\(2\)\}/);
  });
});
