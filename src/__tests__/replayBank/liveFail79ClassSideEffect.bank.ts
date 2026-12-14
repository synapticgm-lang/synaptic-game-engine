/**
 * Brief 79 fault A — a LitRPG housing that hides the level must not take the Quick start class as a side
 * effect of an ordinary pick. Built from the 77 walk (LitRPG 56000, leftover pocket): travel to Cathedral
 * Close, Walk on, Look around (tutorial ends at level 2), then `INTENT_STATUS` (Reach into the pocket)
 * silently set `classId` (null -> fighter). John's decision (2 Dec): the class is settled once at creation.
 * Picks are found by typed action id on the committed pad, never by label text.
 * Brief 107b (D-108): Cathedral Close now has a townsperson whose Talk chip takes Look around's slot on
 * arrival, so the walk Searches there instead; Search ticks quest steps and ends the tutorial the same way.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { classIdOf, tutorialEnded } from '../../game/rules/characterClass';
import { hidesPart } from '../../game/systemHousing';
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

describe('brief 79 fault A — class is not a side effect of a status pick', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: LitRPG 56000 leftover pocket keeps its class across Reach into the pocket', async () => {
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
    expect(hidesPart(raw.systemHousing, 'level')).toBe(true);
    let state = stampOpening(raw);
    const pick = async (test: (id: string) => boolean) => {
      state = await resolveTurnHeadless(state, settings, chipWhere(state, test).label, { dryRun: false });
    };
    await pick((id) => id === 'exit:sp-hub-cathedral-close:travel');
    await pick((id) => id === 'journey:onward');
    await pick((id) => id === 'object:place:Cathedral Close:search');
    expect(tutorialEnded(state), 'fixture setup: tutorial over before the status pick').toBe(true);
    const before = classIdOf(state.character);
    await pick((id) => id === 'INTENT_STATUS');
    expect(writerQueue.openRouterCalls).toBe(0);
    expect(classIdOf(state.character), 'class before the status pick').toBe(before);
  });
});
