/**
 * UI-1 / UI-3 — contrast safety net. Derived tokens must pass text pairs with an empty allowlist.
 * Raw catalog failures stay listed in CATALOG_CONTRAST_ALLOWLIST for colour-edit briefs.
 */
import { describe, expect, it } from 'vitest';
import { SHOP_CATALOG } from './cosmeticCatalog';
import {
  CATALOG_CONTRAST_ALLOWLIST,
  THEME_CONTRAST_ALLOWLIST,
  allowlistKey,
  contrastRatio,
  derivedPreviewColors,
  deriveThemeTokens,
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

describe('UI-1 / UI-3 theme contrast safety net', () => {
  it('contrastRatio is symmetric and matches a known WCAG sample', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });

  it('UI-3: derived tokens pass text pairs for all 27 themes (runtime allowlist empty)', () => {
    expect([...THEME_CONTRAST_ALLOWLIST]).toEqual([]);
    const themes = themePreviews();
    expect(themes.length).toBe(27);

    const unexpected: ContrastFailure[] = [];
    for (const { themeKey, preview } of themes) {
      const live = derivedPreviewColors(preview);
      for (const fail of measureThemeContrast(themeKey, live)) {
        unexpected.push(fail);
      }
      const tokens = deriveThemeTokens(preview);
      expect(contrastRatio(tokens.text, tokens.panel)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.textMuted, tokens.panel)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.accentText, tokens.panel)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tokens.onAccent, tokens.accent)).toBeGreaterThanOrEqual(4.5);
    }
    expect(unexpected, JSON.stringify(unexpected, null, 2)).toEqual([]);
  });

  it('raw catalog failures stay inside CATALOG_CONTRAST_ALLOWLIST (no new authored regressions)', () => {
    const themes = themePreviews();
    const unexpected: ContrastFailure[] = [];
    const seen = new Set<string>();
    for (const { themeKey, preview } of themes) {
      for (const fail of measureThemeContrast(themeKey, preview)) {
        const key = allowlistKey(fail.themeKey, fail.pair);
        if (CATALOG_CONTRAST_ALLOWLIST.has(key)) seen.add(key);
        else unexpected.push(fail);
      }
    }
    expect(unexpected, JSON.stringify(unexpected, null, 2)).toEqual([]);
    const stale = [...CATALOG_CONTRAST_ALLOWLIST].filter((k) => !seen.has(k));
    expect(stale, `stale catalog allowlist rows: ${stale.join(', ')}`).toEqual([]);
  });
});
