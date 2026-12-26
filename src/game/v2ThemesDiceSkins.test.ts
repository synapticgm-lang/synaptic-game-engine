import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DicePreview, type DieSides } from '@/components/DicePreview';
import { SHOP_CATALOG, shopItemById, THEME_ITEMS } from './cosmeticCatalog';
import {
  applySettingsCosmetics,
  applyUiThemeToDocument,
  resolveThemeKitExtras,
  themeBySettingsId,
} from './uiTheme';

const V2_THEMES = [
  {
    id: 'theme.dark-fantasy',
    name: 'Dark Fantasy',
    themeKey: 'dark-fantasy',
    texture: 'obsidian-slate',
    diceId: 'dice.dark-fantasy',
    material: 'carved-obsidian',
  },
  {
    id: 'theme.nocturnal-high-fantasy',
    name: 'Nocturnal High Fantasy',
    themeKey: 'nocturnal-high-fantasy',
    texture: 'midnight-velvet',
    diceId: 'dice.nocturnal-high-fantasy',
    material: 'starlit-pearl',
  },
  {
    id: 'theme.warm-tavern',
    name: 'Warm Tavern',
    themeKey: 'warm-tavern',
    texture: 'hearth-oak',
    diceId: 'dice.warm-tavern',
    material: 'walnut-brass',
  },
  {
    id: 'theme.deep-sci-fi',
    name: 'Deep Sci-Fi',
    themeKey: 'deep-sci-fi',
    texture: 'void-carbon',
    diceId: 'dice.deep-sci-fi',
    material: 'carbon-holo',
  },
] as const;

const DICE: DieSides[] = [4, 6, 8, 10, 12, 20, 100];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('approved v2 UI themes', () => {
  it('registers all four v2 themes without dropping existing looks', () => {
    expect(THEME_ITEMS.length).toBe(27);
    expect(shopItemById('theme.integration-blue')?.name).toBe('Integration Blue');
    expect(shopItemById('theme.vampire-nocturne')?.name).toBe('Vampire Nocturne');
    for (const row of V2_THEMES) {
      const theme = themeBySettingsId(row.id);
      expect(theme.id).toBe(row.id);
      expect(theme.name).toBe(row.name);
      expect(theme.themeKey).toBe(row.themeKey);
      expect(theme.preview?.texture).toBe(row.texture);
      expect(theme.kit?.diceId).toBe(row.diceId);
      expect(theme.preview?.diceMaterial).toBe(row.material);
    }
  });

  it('maps each v2 theme to its matching dice material skin', () => {
    for (const row of V2_THEMES) {
      const dice = shopItemById(row.diceId);
      expect(dice?.slot).toBe('dice');
      expect(dice?.diceSkin?.material).toBe(row.material);
      const extras = resolveThemeKitExtras({
        uiThemeId: row.id,
        fontPackId: 'font.cold-registrar',
        diceCosmeticId: 'dice.system-holo',
        turnFrameCosmeticId: 'frame.glitch-static',
      });
      expect(extras.dice?.id).toBe(row.diceId);
      expect(extras.dice?.diceSkin?.material).toBe(row.material);
    }
  });

  it('keeps an explicit dice pick over the v2 kit default', () => {
    const extras = resolveThemeKitExtras({
      uiThemeId: 'theme.dark-fantasy',
      diceCosmeticId: 'dice.warm-tavern',
    });
    expect(extras.dice?.id).toBe('dice.warm-tavern');
    expect(extras.dice?.diceSkin?.material).toBe('walnut-brass');
  });

  it('loads a saved v2 theme id and falls unknown ids back to Integration Blue', () => {
    expect(themeBySettingsId('theme.warm-tavern').id).toBe('theme.warm-tavern');
    expect(themeBySettingsId('warm-tavern').id).toBe('theme.warm-tavern');
    expect(themeBySettingsId('theme.does-not-exist').id).toBe(THEME_ITEMS[0]!.id);
    expect(themeBySettingsId(undefined).id).toBe('theme.integration-blue');
  });

  it('applies v2 theme tokens and kit dice material onto the document', () => {
    const dataset: Record<string, string> = {};
    const style = new Map<string, string>();
    vi.stubGlobal('document', {
      documentElement: {
        style: {
          setProperty: (k: string, v: string) => style.set(k, v),
          removeProperty: (k: string) => style.delete(k),
        },
        dataset,
      },
    });
    applySettingsCosmetics({
      uiThemeId: 'theme.deep-sci-fi',
      fontPackId: 'font.cold-registrar',
      diceCosmeticId: 'dice.system-holo',
      turnFrameCosmeticId: 'frame.glitch-static',
    });
    expect(dataset.sgmTheme).toBe('deep-sci-fi');
    expect(dataset.sgmTexture).toBe('void-carbon');
    expect(dataset.sgmDice).toBe('carbon-holo');
    expect(style.get('--sgm-accent')?.toLowerCase()).toBe('#2dd4bf');
    applyUiThemeToDocument(themeBySettingsId('theme.dark-fantasy'));
    expect(dataset.sgmTheme).toBe('dark-fantasy');
    expect(dataset.sgmTexture).toBe('obsidian-slate');
  });
});

describe('v2 rolling-dice material skins', () => {
  it('renders every die type with each v2 material without throwing', () => {
    for (const row of V2_THEMES) {
      const item = shopItemById(row.diceId)!;
      for (const die of DICE) {
        const html = renderToStaticMarkup(createElement(DicePreview, { item, die, size: 28 }));
        expect(html).toContain('<svg');
        expect(html).toContain(`data-dice-material="${row.material}"`);
        expect(html).toContain(`data-die="${die}"`);
        expect(html).not.toMatch(/flat colour fill/i);
      }
    }
  });

  it('keeps existing shop dice skins renderable on the same preview', () => {
    const holo = shopItemById('dice.system-holo')!;
    const html = renderToStaticMarkup(createElement(DicePreview, { item: holo, die: 20 }));
    expect(html).toContain('data-dice-material="holo"');
    expect(SHOP_CATALOG.some((item) => item.id === 'dice.dark-fantasy')).toBe(true);
  });
});
