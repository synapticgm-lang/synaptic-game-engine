import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TabletopSheetLayout } from '@/components/TabletopSheetLayout';
import type { DerivedSheet } from './tabletop/characterBuild';
import { applyUiModeLayer, applyUiThemeToDocument, themeBySettingsId } from './uiTheme';

const root = resolve(__dirname, '..');
const css = readFileSync(resolve(root, 'index.css'), 'utf8');

const V2_THEMES = [
  { id: 'theme.dark-fantasy', themeKey: 'dark-fantasy', accent: '#c4a35a' },
  { id: 'theme.nocturnal-high-fantasy', themeKey: 'nocturnal-high-fantasy', accent: '#d4c48a' },
  { id: 'theme.warm-tavern', themeKey: 'warm-tavern', accent: '#d4a054' },
  { id: 'theme.deep-sci-fi', themeKey: 'deep-sci-fi', accent: '#2dd4bf' },
] as const;

const sheet: DerivedSheet = {
  title: 'Human Fighter 1 (Soldier)',
  scores: { STR: 16, DEX: 12, CON: 14, INT: 10, WIS: 11, CHA: 8 },
  pb: 2,
  maxHp: 12,
  hpLine: 'd10 10 +2 CON',
  ac: 16,
  acFrom: 'Chain Mail',
  initiative: 1,
  speed: 30,
  size: 'Medium',
  darkvision: 0,
  passivePerception: 10,
  saves: [
    { key: 'STR', total: 5, proficient: true },
    { key: 'DEX', total: 1, proficient: false },
    { key: 'CON', total: 4, proficient: true },
    { key: 'INT', total: 0, proficient: false },
    { key: 'WIS', total: 0, proficient: false },
    { key: 'CHA', total: -1, proficient: false },
  ],
  skills: [
    { skill: 'Athletics', total: 5, proficient: true, expertise: false },
    { skill: 'Perception', total: 0, proficient: false, expertise: false },
  ],
  traits: ['Resourceful'],
  features: ['Second Wind'],
  originFeats: ['Savage Attacker'],
  languages: ['Common'],
  hitDie: 10,
  spellcasting: {
    ability: 'WIS',
    dc: 12,
    attack: 4,
    cantrips: ['Sacred Flame'],
    prepared: ['Cure Wounds'],
    spellbook: [],
    slots: [{ level: 1, total: 2, left: 1 }],
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('v2 theme tokens on tabletop sheets and side panels', () => {
  it('keeps shared sheet and panel classes on theme tokens', () => {
    expect(css).toMatch(/\.sgm-sheet-box \{/);
    expect(css).toMatch(/\.sgm-sheet-ability \{/);
    expect(css).toMatch(/\.sgm-sheet-shield \{/);
    expect(css).toMatch(/\.sgm-sheet-pip-on \{/);
    expect(css).toMatch(/\.sgm-sheet-bar \{/);
    expect(css).toMatch(/\.sgm-panel-card \{/);
    expect(css).toMatch(/\.sgm-world-map-canvas \{/);
    expect(css).toMatch(/var\(--sgm-accent/);
    expect(css).toMatch(/var\(--sgm-panel/);
    expect(css).toMatch(/var\(--sgm-text/);
  });

  it('gives each v2 theme matching sheet, drawer, and map selectors', () => {
    for (const row of V2_THEMES) {
      expect(css).toContain(`html[data-sgm-theme='${row.themeKey}'] .sgm-sheet-ability`);
      expect(css).toContain(`html[data-sgm-theme='${row.themeKey}'] .sgm-sheet-shield`);
      if (row.themeKey === 'deep-sci-fi') {
        expect(css).toMatch(/html\[data-sgm-theme='deep-sci-fi'\] \.sgm-sheet-shield \{[\s\S]*?clip-path: none;/);
      } else {
        expect(css).toMatch(/html\[data-sgm-theme='dark-fantasy'\] \.sgm-sheet-shield,\s*html\[data-sgm-theme='nocturnal-high-fantasy'\] \.sgm-sheet-shield,\s*html\[data-sgm-theme='warm-tavern'\] \.sgm-sheet-shield \{\s*clip-path: polygon/);
      }
      expect(css).toContain(`html[data-sgm-theme='${row.themeKey}'] .sgm-panel-card`);
      expect(css).toContain(`html[data-sgm-theme='${row.themeKey}'] .sgm-info-panel .bg-slate-900`);
      expect(css).toContain(`html[data-sgm-theme='${row.themeKey}'] .sgm-adventure-map-shell`);
      expect(css).toContain(`html[data-sgm-theme='${row.themeKey}'] .sgm-world-map-canvas`);
    }
  });

  it('leaves classic Integration Blue and Kid Mode sheet rules in place', () => {
    expect(css).toMatch(/html\[data-sgm-kid='1'\] \.sgm-sheet-shield/);
    expect(css).toMatch(/html\[data-sgm-kid='1'\] \.sgm-info-panel/);
    expect(css).not.toMatch(/html\[data-sgm-theme='integration-blue'\] \.sgm-sheet-shield/);
    expect(css).not.toMatch(/^\.sgm-sheet-shield \{[^}]*clip-path:/m);
    const classic = themeBySettingsId('theme.integration-blue');
    expect(classic.themeKey).toBe('integration-blue');
    expect(themeBySettingsId('theme.vampire-nocturne').preview?.texture).toBe('velvet');
  });

  it('applies each v2 theme token set onto the document', () => {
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
    for (const row of V2_THEMES) {
      applyUiThemeToDocument(themeBySettingsId(row.id));
      expect(dataset.sgmTheme).toBe(row.themeKey);
      expect(style.get('--sgm-accent')?.toLowerCase()).toBe(row.accent);
      expect(style.get('--sgm-text')).toBeTruthy();
      expect(style.get('--sgm-panel')).toBeTruthy();
    }
  });

  it('keeps Kid Mode on top of a v2 theme', () => {
    const dataset: Record<string, string> = {};
    vi.stubGlobal('document', {
      documentElement: {
        style: { setProperty: () => {}, removeProperty: () => {} },
        dataset,
      },
    });
    applyUiModeLayer({ engineMode: 'dnd', contentMode: 'kid' });
    applyUiThemeToDocument(themeBySettingsId('theme.dark-fantasy'));
    expect(dataset.sgmKid).toBe('1');
    expect(dataset.sgmTheme).toBe('dark-fantasy');
    expect(dataset.sgmMode).toBe('tabletop');
    applyUiModeLayer({ engineMode: 'dnd', contentMode: 'adult' });
  });

  it('renders live tabletop scores, shields, pips, HP, and spell-slot bars', () => {
    const html = renderToStaticMarkup(
      createElement(TabletopSheetLayout, {
        name: 'Jax',
        sheet,
        hp: 7,
        inventory: [],
      }),
    );
    expect(html).toContain('data-testid="tabletop-sheet-layout"');
    expect(html).toContain('sgm-sheet-ability');
    expect(html).toContain('data-testid="sheet-ability-STR"');
    expect(html).toContain('sgm-sheet-shield');
    expect(html).toContain('data-testid="sheet-shield-armor-class"');
    expect(html).toContain('data-testid="sheet-shield-hit-points"');
    expect(html).toContain('data-testid="sheet-shield-initiative"');
    expect(html).toContain('sgm-sheet-pip-on');
    expect(html).toContain('7/12');
    expect(html).toContain('data-testid="sheet-hp-bar"');
    expect(html).toContain('aria-valuenow="7"');
    expect(html).toContain('data-testid="sheet-spell-slots"');
    expect(html).toContain('1/2');
    expect(html).toContain('Second Wind');
    expect(html).toContain('Athletics');
  });

  it('wires drawers, inventory, quest book, and maps to the shared panel classes', () => {
    const left = readFileSync(resolve(root, 'components/LeftDrawer.tsx'), 'utf8');
    const right = readFileSync(resolve(root, 'components/RightDrawer.tsx'), 'utf8');
    const quests = readFileSync(resolve(root, 'components/QuestLogModal.tsx'), 'utf8');
    const sheetView = readFileSync(resolve(root, 'components/CharacterSheetView.tsx'), 'utf8');
    const character = readFileSync(resolve(root, 'components/CharacterWindow.tsx'), 'utf8');
    const world = readFileSync(resolve(root, 'components/WorldMapModal.tsx'), 'utf8');
    const local = readFileSync(resolve(root, 'components/DungeonMapModal.tsx'), 'utf8');
    expect(left).toContain('sgm-panel-card');
    expect(right).toContain('sgm-panel-card');
    expect(right).toContain('sgm-sheet-bar');
    expect(quests).toContain('sgm-panel-card');
    expect(sheetView).toContain('sgm-sheet-bar');
    expect(character).toContain('sgm-panel-card');
    expect(world).toContain('sgm-world-map-canvas');
    expect(world).toContain('var(--sgm-accent');
    expect(local).toContain('sgm-map-chrome-btn');
    expect(left).not.toMatch(/Dungeons & Dragons/);
    expect(right).not.toMatch(/Dungeons & Dragons/);
  });
});
