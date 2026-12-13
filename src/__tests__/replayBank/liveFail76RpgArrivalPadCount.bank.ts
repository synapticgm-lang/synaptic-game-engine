/**
 * Brief 76 fault A — arrival pad after two trips must keep the mode's count (4 / 4 / 3).
 * Built from the 75 named + real walk: RPG seed 56001 Quick start → Search → travel →
 * Turn back → travel to a second hub → Walk on. On arrival the pad was Search / Wait / Look around
 * (got 3 want 4): every legal exit was withheld because two travel picks sat in the last five.
 * Picks are found by typed action id on the committed pad, never by label text.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { finalSceneOptionChips, sceneOptionCount } from '../../game/finalOptions';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { isJourneyUnderway } from '../../game/travelJourney';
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

function chipWhere(state: GameState, test: (actionId: string) => boolean): { label: string; actionId: string } {
  const chip = (state.offeredPad?.chips ?? []).find((c) => test(c.actionId));
  if (!chip) {
    throw new Error(`fixture setup: no chip on pad ${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  }
  return chip;
}

const isHubExit = (id: string) => /^exit:sr-hub-[^:]+:travel$/.test(id);

describe('brief 76 fault A — arrival pad keeps the scene count after repeat travel', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: arrival after Walk on offers 4 chips including a legal exit', async () => {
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
    state = await resolveTurnHeadless(
      state, settings, chipWhere(state, (id) => /^object:place:.+:search$/.test(id)).label, { dryRun: false },
    );

    const firstTrip = chipWhere(state, isHubExit);
    state = await resolveTurnHeadless(state, settings, firstTrip.label, { dryRun: false });
    expect(isJourneyUnderway(state)).toBe(true);

    state = await resolveTurnHeadless(
      state, settings, chipWhere(state, (id) => id === 'journey:turn-back').label, { dryRun: false },
    );
    expect(isJourneyUnderway(state)).toBe(false);

    const secondTrip = chipWhere(state, (id) => isHubExit(id) && id !== firstTrip.actionId);
    state = await resolveTurnHeadless(state, settings, secondTrip.label, { dryRun: false });
    expect(isJourneyUnderway(state)).toBe(true);

    state = await resolveTurnHeadless(
      state, settings, chipWhere(state, (id) => id === 'journey:onward').label, { dryRun: false },
    );
    expect(writerQueue.openRouterCalls).toBe(0);
    expect(isJourneyUnderway(state)).toBe(false);
    expect(state.completedEvent?.actionId).toBe('journey:onward');

    const want = sceneOptionCount('rpg');
    const committed = state.offeredPad?.chips ?? [];
    const shown = finalSceneOptionChips(state, state.offeredPad?.choices ?? []);
    expect(committed.map((c) => c.actionId), 'committed arrival pad').toHaveLength(want);
    expect(shown.map((c) => c.actionId), 'shown arrival pad').toHaveLength(want);
    expect(shown.some((c) => /^exit:.+:travel$/.test(c.actionId)), 'a legal exit stays on the pad').toBe(true);
  });
});
