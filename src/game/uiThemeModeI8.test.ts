import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applySettingsCosmetics,
  applyUiModeLayer,
  applyUiThemeToDocument,
  themeBySettingsId,
} from './uiTheme';

type FakeRoot = {
  style: { setProperty: () => void; removeProperty: () => void; getPropertyValue: () => string };
  dataset: Record<string, string>;
};

let root: FakeRoot;

beforeEach(() => {
  root = {
    style: { setProperty: () => {}, removeProperty: () => {}, getPropertyValue: () => '' },
    dataset: {},
  };
  vi.stubGlobal('document', {
    documentElement: root,
    head: { appendChild: () => {} },
    createElement: () => ({}),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('UI-10 mode and Kid Mode attributes', () => {
  it('sets data-sgm-mode for LitRPG, RPG and tabletop', () => {
    applyUiModeLayer({ engineMode: 'litrpg', contentMode: 'adult' });
    expect(root.dataset.sgmMode).toBe('litrpg');
    applyUiModeLayer({ engineMode: 'rpg', contentMode: 'adult' });
    expect(root.dataset.sgmMode).toBe('rpg');
    applyUiModeLayer({ engineMode: 'dnd', contentMode: 'adult' });
    expect(root.dataset.sgmMode).toBe('tabletop');
    expect(root.dataset.sgmKid).toBeUndefined();
  });

  it('sets data-sgm-kid in Kid Mode and clears it otherwise', () => {
    applyUiModeLayer({ engineMode: 'rpg', contentMode: 'kid' });
    expect(root.dataset.sgmKid).toBe('1');
    applyUiModeLayer({ engineMode: 'rpg', contentMode: 'adult' });
    expect(root.dataset.sgmKid).toBeUndefined();
  });

  it('keeps the mode and kid attributes when the theme is applied again', () => {
    applyUiModeLayer({ engineMode: 'dnd', contentMode: 'kid' });
    applySettingsCosmetics({ uiThemeId: 'theme.integration-blue' });
    expect(root.dataset.sgmMode).toBe('tabletop');
    expect(root.dataset.sgmKid).toBe('1');
    expect(root.dataset.sgmTheme).toBe('integration-blue');
  });

  it('swaps a gothic horror frame family out in Kid Mode and keeps the equipped theme', () => {
    applyUiModeLayer({ engineMode: 'litrpg', contentMode: 'kid' });
    applyUiThemeToDocument(themeBySettingsId('theme.vampire-nocturne'));
    expect(root.dataset.sgmTheme).toBe('vampire-nocturne');
    expect(root.dataset.sgmFrameFamily).toBe('plain-line');
    expect(root.dataset.sgmFrame).toBe('plain');

    applyUiModeLayer({ engineMode: 'litrpg', contentMode: 'adult' });
    applyUiThemeToDocument(themeBySettingsId('theme.vampire-nocturne'));
    expect(root.dataset.sgmFrameFamily).toBe('gothic');
  });

  it('leaves a non-horror frame family as equipped in Kid Mode', () => {
    applyUiModeLayer({ engineMode: 'rpg', contentMode: 'kid' });
    applyUiThemeToDocument(themeBySettingsId('theme.dwarf-forgehall'));
    expect(root.dataset.sgmFrameFamily).toBe('heavy');
  });
});
