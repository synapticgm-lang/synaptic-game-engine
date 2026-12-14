/**
 * Brief 80 fault A — LitRPG status pick on the road must not move the PC off the road.
 * Built from the 80v default walk (LitRPG 56000): T8 `Reach into the pocket` (INTENT_STATUS) on the
 * back streets toward Contract Hall backfired with `missing-target place:On the road between places`.
 * T6 Search had spent a 0.25 h slice of the 0.5 h leg; the pocket pick spent the second slice, finished
 * the leg and moved the PC to Contract Hall before the packet check. T2 made the same pick on the same
 * kind of road (no slice spent yet) and passed. Picks are found by typed action id on the committed pad.
 * Brief 107b (D-108): the recorded T4 Wait at Cathedral Close is not offered on arrival now that a townsperson
 * is there; T4 is Reach into the pocket, which also ticks no quest step, never rolls and does not move.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { isStorytellerRetryPage } from '../../game/openingWriterNotes';
import { UNDERWAY_HERE } from '../../game/locationName';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue } from './writerQueue';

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

function chipWhere(state: GameState, test: (actionId: string) => boolean): { label: string; actionId: string } {
  const chip = (state.offeredPad?.chips ?? []).find((c) => test(c.actionId));
  if (!chip) {
    throw new Error(`fixture setup: no chip on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  }
  return chip;
}

describe('brief 80 fault A — a status pick on the road stays on the road', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: LitRPG 56000 T8 Reach into the pocket after a road Search commits, PC still underway', async () => {
    resetWriterQueue();
    const settings = baseSettings();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const { state: raw } = buildNewGameState({
      bibleId: 'summoned-pact',
      characterName: 'Jax',
      seed: 56000,
      personality: 'cold-system',
      engineMode: 'litrpg',
    });
    let state = stampOpening(raw);
    const pick = async (test: (id: string) => boolean) => {
      state = await resolveTurnHeadless(state, settings, chipWhere(state, test).label, { dryRun: false });
    };
    await pick((id) => id === 'exit:sp-hub-cathedral-close:travel');
    await pick((id) => id === 'INTENT_STATUS');
    await pick((id) => id === 'journey:onward');
    await pick((id) => id === 'INTENT_STATUS');
    await pick((id) => id === 'exit:sp-hub-contract-hall:travel');
    await pick((id) => id === `object:place:${UNDERWAY_HERE}:search`);
    await pick((id) => id === 'INTENT_LOOK_AROUND');
    const legsBefore = state.journey?.legsDone;
    expect(state.currentLocation).toBe(UNDERWAY_HERE);

    await pick((id) => id === 'INTENT_STATUS');

    expect(isStorytellerRetryPage(state)).toBe(false);
    expect(state.pendingWriterRetry ?? null).toBeNull();
    expect(state.completedEvent?.actionId).toBe('INTENT_STATUS');
    expect(state.currentLocation).toBe(UNDERWAY_HERE);
    expect(state.journey?.legsDone).toBe(legsBefore);
  }, 120_000);
});
