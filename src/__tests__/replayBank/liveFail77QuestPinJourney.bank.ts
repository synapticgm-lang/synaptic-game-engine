/**
 * Brief 77 fault B — on a journey leg the open-quest pin must not offer a second move to the
 * trip's own destination or origin: typed `journey:onward` / `journey:turn-back` already move there.
 * Built from the 76 walks: RPG 56001 Quick start → Search → travel (road pad had
 * `Travel toward Consul Caravan Camp` beside Walk on to Consul Caravan Camp); LitRPG 56000
 * travel → Turn back → travel (road pad had `exit:Cathedral Close:travel` beside Walk on).
 * Picks are found by typed action id on the committed pad, never by label text.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { ORIGIN_QUICK_START_CHIP } from '../../game/rules/rpgOrigin';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { isJourneyUnderway } from '../../game/travelJourney';
import { hubsForBibleId, matchHub } from '../../game/outdoorHubs';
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

/** The place an `exit:<dest>:travel` chip moves to, as a hub id when the bible has that hub. */
function placeKey(state: GameState, name: string): string {
  const hub = matchHub(hubsForBibleId(state.campaignBibleId), name);
  return (hub?.id ?? name).trim().toLowerCase();
}

function exitsToTripEnds(state: GameState): string[] {
  const j = state.journey!;
  const ends = new Set([placeKey(state, j.to), placeKey(state, j.from)]);
  return (state.offeredPad?.chips ?? [])
    .map((c) => c.actionId)
    .filter((id) => id.startsWith('exit:') && id.endsWith(':travel'))
    .filter((id) => ends.has(placeKey(state, id.slice('exit:'.length, -':travel'.length))));
}

describe('brief 77 fault B — quest pin on a journey leg', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: RPG road pad has no exit to the trip destination beside Walk on', async () => {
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
    state = await resolveTurnHeadless(
      state, settings, chipWhere(state, (id) => /^exit:sr-hub-[^:]+:travel$/.test(id)).label, { dryRun: false },
    );
    expect(writerQueue.openRouterCalls).toBe(0);
    expect(isJourneyUnderway(state)).toBe(true);
    expect(state.offeredPad?.chips?.some((c) => c.actionId === 'journey:onward')).toBe(true);
    expect(exitsToTripEnds(state), JSON.stringify(state.offeredPad?.chips)).toEqual([]);
  });

  it('must-fail-first: LitRPG road pad has no exit to the trip destination beside Walk on', async () => {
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
    const close = (id: string) => id === 'exit:sp-hub-cathedral-close:travel';
    state = await resolveTurnHeadless(state, settings, chipWhere(state, close).label, { dryRun: false });
    state = await resolveTurnHeadless(
      state, settings, chipWhere(state, (id) => id === 'journey:turn-back').label, { dryRun: false },
    );
    state = await resolveTurnHeadless(state, settings, chipWhere(state, close).label, { dryRun: false });
    expect(writerQueue.openRouterCalls).toBe(0);
    expect(isJourneyUnderway(state)).toBe(true);
    expect(state.offeredPad?.chips?.some((c) => c.actionId === 'journey:onward')).toBe(true);
    expect(exitsToTripEnds(state), JSON.stringify(state.offeredPad?.chips)).toEqual([]);
  });
});
