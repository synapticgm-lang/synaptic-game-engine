import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SHOP_CATALOG, THEME_ITEMS } from './cosmeticCatalog';
import { applyUiThemeToDocument, PLAY_PROSE_FONT_STACK, readablePlayStoryStack, themeBySettingsId } from './uiTheme';

const root = resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(resolve(root, rel), 'utf8');

describe('j13 UI-2: fonts are served by the app itself (D-148)', () => {
  it('the stylesheet and theme code make no request to Google Fonts', () => {
    expect(read('src/index.css')).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
    expect(read('src/game/uiTheme.ts')).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
  });

  it('applying a theme adds no Google Fonts stylesheet to the page', () => {
    const appended: { href?: string }[] = [];
    const style = new Map<string, string>();
    const doc = {
      documentElement: {
        style: {
          setProperty: (k: string, v: string) => style.set(k, v),
          removeProperty: (k: string) => style.delete(k),
        },
        dataset: {} as Record<string, string>,
      },
      createElement: () => ({}),
      head: { appendChild: (el: { href?: string }) => appended.push(el) },
    };
    const prev = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = doc;
    try {
      for (const theme of THEME_ITEMS) applyUiThemeToDocument(theme);
    } finally {
      (globalThis as { document?: unknown }).document = prev;
    }
    expect(appended.filter((el) => /fonts\.googleapis\.com/.test(el.href ?? ''))).toEqual([]);
  });

  it('the entry imports the self-hosted font faces the themes use', () => {
    const main = read('src/main.tsx');
    for (const face of [
      'inter',
      'cinzel',
      'cinzel-decorative',
      'cormorant-garamond',
      'crimson-pro',
      'grenze-gotisch',
      'libre-baskerville',
      'medievalsharp',
      'orbitron',
      'special-elite',
      'spectral',
    ]) {
      expect(main, face).toMatch(new RegExp(`@fontsource/${face}/`));
    }
    const pkg = JSON.parse(read('package.json'));
    expect(Object.keys(pkg.dependencies ?? {}).some((d) => d.startsWith('@fontsource/'))).toBe(true);
  });
});

describe('j13: Playfair is removed from the theme catalog and font lists (D-150)', () => {
  it('no shop item names Playfair in its fonts or blurb', () => {
    const named = SHOP_CATALOG.filter((item) =>
      /playfair/i.test(
        [item.blurb, item.preview?.fontUi, item.preview?.fontStory].filter(Boolean).join(' '),
      ),
    ).map((item) => item.id);
    expect(named).toEqual([]);
  });

  it('theme display stacks and stylesheet font lists do not name Playfair', () => {
    // The only allowed mention is the prose guard that keeps display faces out of story text.
    const theme = read('src/game/uiTheme.ts')
      .split('\n')
      .filter((line) => !line.startsWith('const SMASH_DISPLAY_FACE'))
      .join('\n');
    expect(theme).not.toMatch(/Playfair/i);
    expect(read('src/index.css')).not.toMatch(/Playfair/i);
  });

  it('the prose guard still sends a saved Playfair story stack to the readable book serif', () => {
    expect(readablePlayStoryStack('"Playfair Display", Georgia, serif')).toBe(PLAY_PROSE_FONT_STACK);
  });

  it('Noir Crimson, Ember Depths and Vampire Nocturne prose uses the readable book serif', () => {
    for (const id of ['theme.noir-crimson', 'theme.ember-depths', 'theme.vampire-nocturne']) {
      expect(themeBySettingsId(id).preview?.fontStory, id).toMatch(/Libre Baskerville/);
    }
  });
});

describe('j13: pixelmatch screenshot comparison helper (D-149)', () => {
  it('pixelmatch is a dev dependency and the ui-shots comparison helper exists', () => {
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.devDependencies?.pixelmatch).toBeTruthy();
    expect(existsSync(resolve(root, 'scripts/ui-shots/compare.mjs'))).toBe(true);
  });
});
