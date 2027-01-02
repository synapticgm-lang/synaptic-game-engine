import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname);

describe('brief 35 UI: toast stack, Themes Save, merchant honesty', () => {
  it('ToastStack owns save status in the same fixed stack (no second fixed corner)', () => {
    const toast = readFileSync(resolve(root, 'ToastStack.tsx'), 'utf8');
    const auto = readFileSync(resolve(root, 'AutoSaveIndicator.tsx'), 'utf8');
    const app = readFileSync(resolve(root, '../App.tsx'), 'utf8');
    expect(toast).toMatch(/saveStatus/);
    expect(toast).toMatch(/AutoSaveIndicator/);
    expect(auto).not.toMatch(/fixed bottom-4 right-4/);
    expect(app).toMatch(/saveStatus=\{/);
    expect(app).not.toMatch(/<AutoSaveIndicator\b/);
  });

  it('Themes locker leaves bottom padding so the sticky Save bar does not cover tiles', () => {
    const menu = readFileSync(resolve(root, 'MainMenu.tsx'), 'utf8');
    // ThemesTab root uses pb that clears the sticky Save look bar.
    expect(menu).toMatch(/pb-24|pb-28|pb-\[6rem\]|pb-\[7rem\]/);
    expect(menu).toMatch(/sticky bottom-0/);
  });

  it('Merchant header follows merchant presence; Salvage is disabled when the check fails', () => {
    const w = readFileSync(resolve(root, 'MerchantWindow.tsx'), 'utf8');
    expect(w).toMatch(/Trading with|merchant\.npcName/);
    expect(w).not.toMatch(/No vendor present\./);
    expect(w).toMatch(/disabled=\{!check\.ok\}|disabled=\{!check\.ok \|\|/);
  });

  it('theme / shop tiles show one currency via shopCatalogPrice or priceGbp alone', () => {
    const menu = readFileSync(resolve(root, 'MainMenu.tsx'), 'utf8');
    expect(menu).not.toMatch(/\$\{theme\.priceGbp\} · \$\{theme\.priceUsd\}/);
    expect(menu).not.toMatch(/\$\{item\.priceGbp\} · \$\{item\.priceUsd\}/);
  });
});

describe('approved v2 UI themes register in the existing catalog', () => {
  it('Themes locker still lists kit sets, including the four v2 looks', () => {
    const menu = readFileSync(resolve(root, 'MainMenu.tsx'), 'utf8');
    expect(menu).toMatch(/RACE_THEME_ITEMS/);
    const catalog = readFileSync(resolve(root, '../game/cosmeticCatalog.ts'), 'utf8');
    for (const id of [
      'theme.dark-fantasy',
      'theme.nocturnal-high-fantasy',
      'theme.warm-tavern',
      'theme.deep-sci-fi',
    ]) {
      expect(catalog).toContain(id);
    }
  });
});
