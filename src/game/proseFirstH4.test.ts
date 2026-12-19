/**
 * Queue h job h4 — read the prose first; stat points offered, not forced.
 * Live screen path: ActionBar, SystemNoticeWindow, CharacterProgression, CenterPanel scroll.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ActionBar } from '../components/qol/ActionBar';
import { CharacterProgression } from '../components/CharacterProgression';
import { SystemNoticeWindow } from '../components/SystemNoticeWindow';
import { createInitialState } from './defaults';
import { resolveOfferedChoices } from './playTranscript';
import { sceneOptionCount } from './finalOptions';
import { STAT_SYSTEM_CHOICE_CHIP, statChip, unspentStatPoints } from './rules/abilityPoints';
import { clampSystemHousing } from './systemHousing';
import type { GameState } from './types';
import { scrollPlayLogToNewProse } from './playLogScroll';

const centerSrc = readFileSync(resolve(__dirname, '../components/CenterPanel.tsx'), 'utf8');
const noticeSrc = readFileSync(resolve(__dirname, '../components/SystemNoticeWindow.tsx'), 'utf8');
const sheetSrc = readFileSync(resolve(__dirname, '../components/CharacterProgression.tsx'), 'utf8');

const SCENE4 = ['Look around', 'Wait', 'Talk to the handler', 'Walk on'];

function installNodeShims(): void {
  const g = globalThis as unknown as { localStorage?: Storage; window?: { localStorage: Storage } };
  if (g.localStorage) return;
  const store = new Map<string, string>();
  const ls = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;
  g.localStorage = ls;
  if (!g.window) g.window = { localStorage: ls };
}

function litrpgLevelUp(over: Partial<GameState> = {}): GameState {
  installNodeShims();
  const state = createInitialState('Fate setup', 'litrpg') as GameState;
  state.campaignBibleId = 'summoned-pact';
  state.systemHousing = clampSystemHousing({
    housing: 'private_window',
    parts: { skills: true, quest_list: true, pocket: true, shop: true } as never,
  });
  state.openingEstablishment = {
    ...(state.openingEstablishment as GameState['openingEstablishment']),
    complete: true,
    pending: [],
    answers: { ...(state.openingEstablishment?.answers ?? {}) },
    sceneWritten: true,
  };
  state.turn = 5;
  state.activeEncounter = null;
  state.roundCombat = null;
  state.classOffer = null;
  state.character = {
    ...state.character,
    name: 'Jax',
    level: 2,
    classId: 'fighter',
    statAllocations: [],
  };
  state.choices = [...SCENE4];
  Object.assign(state, over);
  return state;
}

function renderBar(state: GameState, extra: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(
    createElement(ActionBar, { state, busy: false, onAction: () => {}, engineMode: 'litrpg', ...extra }),
  );
}

describe('h4 prose first, stat points offered', () => {
  it('a new turn scrolls to the top of the new prose, not the bottom of the log', () => {
    expect(centerSrc).not.toMatch(/scrollHeight/);
    expect(centerSrc).not.toMatch(/block:\s*['"]end['"]/);
    expect(centerSrc).toMatch(/scrollPlayLogToNewProse/);
    const calls: { block?: string; top?: number }[] = [];
    const newest = {
      scrollIntoView(opts: { block?: string }) {
        calls.push({ block: opts.block });
      },
    };
    const log = {
      querySelectorAll(sel: string) {
        expect(sel).toBe('[data-sgm-new-prose]');
        return [newest];
      },
      scrollTo(opts: { top: number }) {
        calls.push({ top: opts.top });
      },
    };
    scrollPlayLogToNewProse(log as unknown as HTMLElement);
    expect(calls).toEqual([{ block: 'start' }]);
  });

  it('the System notice window stays closed until Check System is tapped', () => {
    expect(centerSrc).toMatch(/useState\(false\)/);
    expect(centerSrc).toMatch(/setSystemNoticeOpen\(true\)/);
    const closed = renderToStaticMarkup(
      createElement(SystemNoticeWindow, {
        open: false,
        lines: ['Level up — level 2.'],
        engineMode: 'litrpg',
        onClose: () => {},
        onOpenCharacterSheet: () => {},
      }),
    );
    expect(closed).toBe('');
    const opened = renderToStaticMarkup(
      createElement(SystemNoticeWindow, {
        open: true,
        lines: ['Level up — level 2.'],
        engineMode: 'litrpg',
        onClose: () => {},
        onOpenCharacterSheet: () => {},
      }),
    );
    expect(opened).toContain('data-testid="system-notice-window"');
    expect(opened).toContain('Level up — level 2.');
  });

  it('Status turn results stay below the prose in the log row', () => {
    const proseAt = centerSrc.indexOf('<FormattedText content={displayContent}');
    const statusAt = centerSrc.indexOf('<SystemLogPanel');
    expect(proseAt).toBeGreaterThan(0);
    expect(statusAt).toBeGreaterThan(proseAt);
  });

  it('waiting stat points show Spend stat points now? and keep the 4 scene options', () => {
    const state = litrpgLevelUp();
    expect(unspentStatPoints(state)).toBe(1);
    const scene = resolveOfferedChoices(state);
    expect(scene).toHaveLength(sceneOptionCount('litrpg'));
    const html = renderBar(state);
    expect(html).toContain('Spend stat points now?');
    expect(html).toContain('Yes');
    expect(html).toContain('No');
    expect(html).not.toContain('System — 1 stat point to spend');
    expect(html).not.toContain(statChip('STR'));
    expect(html).not.toContain(STAT_SYSTEM_CHOICE_CHIP);
    for (const label of scene) expect(html).toContain(label);
  });

  it('Yes opens the existing stat-point picker and hides the scene row while picking', () => {
    const state = litrpgLevelUp();
    const html = renderBar(state, { statSpendPickerOpen: true });
    expect(html).toContain('System — 1 stat point to spend');
    expect(html).toContain(statChip('STR'));
    expect(html).toContain(STAT_SYSTEM_CHOICE_CHIP);
    expect(html).not.toContain('Look around');
    expect(html).not.toContain('Spend stat points now?');
  });

  it('No keeps the unspent point and shows the scene options', () => {
    const state = litrpgLevelUp();
    const html = renderBar(state, { statSpendAskDismissed: true });
    expect(unspentStatPoints(state)).toBe(1);
    expect(html).not.toContain('Spend stat points now?');
    expect(html).not.toContain('System — 1 stat point to spend');
    expect(html).not.toContain(statChip('STR'));
    const scene = resolveOfferedChoices(state);
    expect(scene).toHaveLength(4);
    for (const label of scene) expect(html).toContain(label);
  });

  it('saved points can be spent later from Check System and the character sheet', () => {
    const state = litrpgLevelUp();
    expect(noticeSrc).toMatch(/onSpendStatPoints/);
    expect(sheetSrc).toMatch(/onSpendStatPoints/);
    const sheet = renderToStaticMarkup(
      createElement(CharacterProgression, { state, onSpendStatPoints: () => {} }),
    );
    expect(sheet).toContain('Spend stat points');
    expect(sheet).toMatch(/data-testid="progress-spend-stats"/);
    const notices = renderToStaticMarkup(
      createElement(SystemNoticeWindow, {
        open: true,
        lines: ['Level up — level 2.'],
        engineMode: 'litrpg',
        onClose: () => {},
        onOpenCharacterSheet: () => {},
        unspentStatPoints: 1,
        onSpendStatPoints: () => {},
      }),
    );
    expect(notices).toMatch(/Spend stat points/);
  });
});
