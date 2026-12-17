/**
 * UI-1 — contrast safety net. Passes today with a named allowlist; fails if a theme gets worse
 * (new failing pair not on the allowlist) or if an allowlisted pair is removed from the set while still failing.
 */
import { describe, expect, it } from 'vitest';
import { SHOP_CATALOG } from './cosmeticCatalog';
import {
  THEME_CONTRAST_ALLOWLIST,
  allowlistKey,
  contrastRatio,
  measureThemeContrast,
  type ContrastFailure,
  type ThemePreviewColors,
} from './themeContrast';

function themePreviews(): Array<{ themeKey: string; preview: ThemePreviewColors }> {
  return SHOP_CATALOG.filter((item) => item.slot === 'theme' && item.themeKey && item.preview).map((item) => ({
    themeKey: item.themeKey!,
    preview: {
      accent: item.preview!.accent,
      bg: item.preview!.bg,
      panel: item.preview!.panel,
      text: item.preview!.text,
      muted: item.preview!.muted,
    },
  }));
}

describe('UI-1 theme contrast safety net', () => {
  it('contrastRatio is symmetric and matches a known WCAG sample', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });

  it('every catalog theme: failures are only the named allowlist (no new regressions)', () => {
    const themes = themePreviews();
    expect(themes.length).toBe(23);

    const unexpected: ContrastFailure[] = [];
    const seenAllowlisted = new Set<string>();

    for (const { themeKey, preview } of themes) {
      for (const fail of measureThemeContrast(themeKey, preview)) {
        const key = allowlistKey(fail.themeKey, fail.pair);
        if (THEME_CONTRAST_ALLOWLIST.has(key)) {
          seenAllowlisted.add(key);
        } else {
          unexpected.push(fail);
        }
      }
    }

    expect(unexpected, JSON.stringify(unexpected, null, 2)).toEqual([]);

    // Allowlist entries that already pass must be removed (UI-3 shrinks the list; do not keep stale rows).
    const stale = [...THEME_CONTRAST_ALLOWLIST].filter((k) => !seenAllowlisted.has(k));
    expect(stale, `stale allowlist rows (pair now passes): ${stale.join(', ')}`).toEqual([]);
  });
});
