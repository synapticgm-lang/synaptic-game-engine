/**
 * Brief 77 fault C — two leave-family picks in the last four player lines must not withhold
 * travel (H3, John 27 Nov: repeats rank lower, never withheld). The leave recency starve in
 * padUniverse added both `leave` and `travel` to excludedPadFamilies, so the one 4/4/3 owner
 * (finalSceneOptionChips, reached through the live pad shaper) refused every exit in its refill.
 * State: RPG seed 56001 Quick start → Search at Salt Road Waystation (hub exits on the pad).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { sceneOptionCount } from '../../game/finalOptions';
import { excludedPadFamilies } from '../../game/padUniverse';
import { shapePlayerOptionsAsRecords } from '../../game/playerOptions';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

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

function baseSettings(): Settings {
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

const isExit = (id: string) => /^exit:.+:travel$/.test(id);

describe('brief 77 fault C — leave recency never withholds travel', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: two leave-family lines in the last four keep the exits on the pad', async () => {
    resetWriterQueue();
    const settings = baseSettings();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const { state: raw } = buildNewGameState({
      bibleId: 'salt-road-heist',
      characterName: 'Jax',
      seed: 56001,
      personality: 'cold-system',
      engineMode: 'rpg',
    });
    let state = stampOpening(raw);
    state = await resolveTurnHeadless(state, settings, ORIGIN_QUICK_START_CHIP, { dryRun: false });
    const search = (state.offeredPad?.chips ?? []).find((c) => /^object:place:.+:search$/.test(c.actionId));
    if (!search) throw new Error(`fixture setup: no search chip ${JSON.stringify(state.offeredPad?.chips)}`);
    state = await resolveTurnHeadless(state, settings, search.label, { dryRun: false });
    expect(writerQueue.openRouterCalls).toBe(0);
    const livePad = (s: GameState) => shapePlayerOptionsAsRecords(s, s.offeredPad?.choices ?? []);
    const before = livePad(state);
    expect(before.some((c) => isExit(c.actionId)), 'fixture setup: an exit is legal here').toBe(true);

    const t = state.turn ?? 0;
    const leaveTwice: GameState = {
      ...state,
      log: [
        ...(state.log ?? []),
        { id: 'p77a', role: 'player', content: 'Walk away', timestamp: t * 10 + 1 },
        { id: 'g77a', role: 'gm', content: 'You walked a few steps off.', timestamp: t * 10 + 2 },
        { id: 'p77b', role: 'player', content: 'Leave through the nearest exit', timestamp: t * 10 + 3 },
        { id: 'g77b', role: 'gm', content: 'You came back to the yard.', timestamp: t * 10 + 4 },
      ],
    } as GameState;
    expect([...excludedPadFamilies(leaveTwice)]).not.toContain('travel');
    const after = livePad(leaveTwice);
    expect(after.map((c) => c.actionId)).toHaveLength(sceneOptionCount('rpg'));
    expect(after.some((c) => isExit(c.actionId)), JSON.stringify(after)).toBe(true);
  });
});
