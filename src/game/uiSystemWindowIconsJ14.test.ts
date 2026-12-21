import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SHOP_CATALOG, shopItemById } from './cosmeticCatalog';
import { applySettingsCosmetics } from './uiTheme';
import { createDefaultSettings } from './defaults';
import { CREDIT_SECTIONS } from '@/legal/credits';
import { LitrpgSystemWindowPanel } from '@/components/LitrpgSystemWindow';
import { SystemNoticeWindow } from '@/components/SystemNoticeWindow';
import { QuestLogModal } from '@/components/QuestLogModal';
import { CreditsPage } from '@/components/CreditsPage';
import { GAME_ICONS_CREDITS } from '@/components/icons/SgmIcon';

const root = resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(resolve(root, rel), 'utf8');

function withDocument<T>(run: (dataset: Record<string, string>, style: Map<string, string>) => T): T {
  const dataset: Record<string, string> = {};
  const style = new Map<string, string>();
  const prev = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    documentElement: {
      style: {
        setProperty: (k: string, v: string) => style.set(k, v),
        removeProperty: (k: string) => style.delete(k),
        getPropertyValue: (k: string) => style.get(k) ?? '',
      },
      dataset,
    },
    createElement: () => ({}),
    head: { appendChild: () => undefined },
  };
  try {
    return run(dataset, style);
  } finally {
    (globalThis as { document?: unknown }).document = prev;
  }
}

describe('j14: Cold Registrar Window is a System window style (D-151)', () => {
  it('equipping system.cold-registrar marks the document with the cold registrar System window style', () => {
    withDocument((dataset) => {
      applySettingsCosmetics({
        ...createDefaultSettings(),
        uiThemeId: 'theme.parchment-ledger',
        systemWindowCosmeticId: 'system.cold-registrar',
      });
      expect(dataset.sgmSystemWindowStyle).toBe('cold-registrar');
    });
  });

  it('equipping either bundle that includes the Cold Registrar Window applies the same style', () => {
    const bundles = SHOP_CATALOG.filter((item) => item.includes?.includes('system.cold-registrar')).map((i) => i.id);
    expect(bundles.sort()).toEqual(['bundle.integration-starter', 'bundle.ledger-scholar']);
    withDocument((dataset) => {
      for (const id of bundles) {
        applySettingsCosmetics({ ...createDefaultSettings(), uiThemeId: 'theme.dwarf-forgehall', systemWindowCosmeticId: id });
        expect(dataset.sgmSystemWindowStyle, id).toBe('cold-registrar');
      }
    });
  });

  it('with no System window style equipped, the window keeps the theme look', () => {
    withDocument((dataset) => {
      applySettingsCosmetics({ ...createDefaultSettings(), systemWindowCosmeticId: 'system.cold-registrar' });
      applySettingsCosmetics({ ...createDefaultSettings(), systemWindowCosmeticId: '' });
      expect(dataset.sgmSystemWindowStyle).toBeUndefined();
    });
  });

  it('the cold registrar style paints the System window cyan on slate from the Integration Blue panel colours', () => {
    const css = read('src/index.css');
    const block = css.slice(css.indexOf("html[data-sgm-system-window-style='cold-registrar']"));
    expect(block.length).toBeGreaterThan(0);
    const integration = shopItemById('theme.integration-blue')!.preview!;
    expect(integration.accent).toBe('#22d3ee');
    expect(integration.panel).toBe('#0f172a');
    withDocument((_dataset, style) => {
      applySettingsCosmetics({ ...createDefaultSettings(), uiThemeId: 'theme.parchment-ledger', systemWindowCosmeticId: 'system.cold-registrar' });
      expect(style.get('--sgm-cold-registrar-accent')).toBe(integration.accent);
      expect(style.get('--sgm-cold-registrar-panel')).toBe(integration.panel);
      expect(style.get('--sgm-cold-registrar-bg')).toBe(integration.bg);
    });
    expect(block).toMatch(/--sgm-cold-registrar-accent/);
  });

  it('both System window components carry the class the style targets', () => {
    const panel = renderToStaticMarkup(createElement(LitrpgSystemWindowPanel, { window: { heading: 'SYSTEM', lines: ['Level: 1'] } }));
    expect(panel).toContain('sgm-system-window');
    expect(panel).toContain('data-sgm-system-window');
    const notice = renderToStaticMarkup(
      createElement(SystemNoticeWindow, { open: true, lines: ['Level Up'], onClose: () => undefined, onOpenCharacterSheet: () => undefined }),
    );
    expect(notice).toContain('sgm-system-window');
  });

  it('the Themes screen can equip the System window style and the bundles that include it', () => {
    const menu = read('src/components/MainMenu.tsx');
    expect(menu).toMatch(/systemWindowCosmeticId/);
    expect(menu).toMatch(/label="System window"/);
  });

  it('shop ids and prices for the window and its bundles are unchanged', () => {
    const prices = Object.fromEntries(
      ['system.cold-registrar', 'bundle.integration-starter', 'bundle.ledger-scholar'].map((id) => {
        const item = shopItemById(id)!;
        return [id, `${item.priceGbp} ${item.priceUsd}`];
      }),
    );
    expect(prices).toEqual({
      'system.cold-registrar': '£1.99 $1.99',
      'bundle.integration-starter': '£7.99 $9.99',
      'bundle.ledger-scholar': '£7.99 $9.99',
    });
  });
});

describe('j14 UI-11: icons wrapper, game-icons credit, theme tint (D-152)', () => {
  it('has a small icons wrapper that renders game-icons glyphs and lucide icons', () => {
    expect(existsSync(resolve(root, 'src/components/icons/SgmIcon.tsx'))).toBe(true);
    const wrapper = read('src/components/icons/SgmIcon.tsx');
    expect(wrapper).toMatch(/game-icons/);
    expect(wrapper).toMatch(/lucide-react/);
    expect(wrapper).toMatch(/fill="currentColor"/);
    expect(wrapper).toMatch(/sgm-icon/);
  });

  it('icons are tinted by the theme through --sgm-icon', () => {
    const css = read('src/index.css');
    expect(css).toMatch(/--sgm-icon:\s*var\(--sgm-accent/);
    expect(css).toMatch(/\.sgm-icon\s*\{[^}]*color:\s*var\(--sgm-icon/);
  });

  it('credits every game-icons author used with the required credit line, on the Credits page and in Settings', () => {
    const wrapper = existsSync(resolve(root, 'src/components/icons/SgmIcon.tsx')) ? read('src/components/icons/SgmIcon.tsx') : '';
    const authors = [...wrapper.matchAll(/author:\s*'([^']+)'/g)].map((m) => m[1]);
    expect(authors.length).toBeGreaterThan(0);
    const credits = CREDIT_SECTIONS.flatMap((s) => s.rows).map((r) => `${r.work} ${r.source} ${r.notice ?? ''} ${r.usedFor}`).join('\n');
    const page = renderToStaticMarkup(createElement(CreditsPage));
    const settings = read('src/components/SettingsModal.tsx');
    expect(settings).toMatch(/GAME_ICONS_CREDITS/);
    for (const author of new Set(authors)) {
      const line = `Icons made by ${author}. Available on https://game-icons.net`;
      expect(credits, author).toContain(line);
      expect(page, author).toContain(line);
      expect(GAME_ICONS_CREDITS.join('\n'), author).toContain(line);
    }
  });

  it('emoji in the chrome are replaced by wrapper icons', () => {
    for (const file of [
      'src/components/QuestLogModal.tsx',
      'src/components/RightDrawer.tsx',
      'src/components/CenterPanel.tsx',
      'src/components/comic/ComicGrid.tsx',
    ]) {
      expect(read(file), file).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2705}\u{26AA}\u{26A1}\u{2605}\u{2715}\u{2694}]/u);
      expect(read(file), file).toMatch(/SgmIcon/);
    }
  });

  it('a quest objective says in words whether it is done, so the icon is not the only cue', () => {
    const html = renderToStaticMarkup(
      createElement(QuestLogModal, {
        isOpen: true,
        onClose: () => undefined,
        quests: [
          {
            id: 'q1',
            name: 'Test quest',
            description: 'Goal',
            type: 'main',
            status: 'active',
            revealed: true,
            objectives: [
              { id: 'o1', description: 'Find the key', completed: true },
              { id: 'o2', description: 'Open the gate', completed: false },
            ],
          } as never,
        ],
      }),
    );
    expect(html).toContain('Done');
    expect(html).toContain('Not done');
    expect(html).not.toMatch(/✅|⚪/);
  });
});
