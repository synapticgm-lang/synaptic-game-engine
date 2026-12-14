/**
 * Brief 106 — `circling.openingPlace` is the place where the run began, never the road label.
 * 43c probe: after `stampOpening` it is unset, and the first travel turn (LitRPG 56000 `Travel toward
 * Cathedral Close`) stored the post-turn HERE "On the road between places", which has no place record.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { applySaveRepair } from '../../game/saveMigration';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { isRoadLabel } from '../../game/travelJourney';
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

const ROAD = 'On the road between places';

function settings(): Settings {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

function litrpg56000(): GameState {
  const { state } = buildNewGameState({
    bibleId: 'summoned-pact',
    characterName: 'Jax',
    seed: 56000,
    personality: 'cold-system',
    engineMode: 'litrpg',
  });
  return stampOpening(state);
}

function tabletop56002(): GameState {
  const { state } = buildNewGameState({
    bibleId: 'cursed-keep',
    characterName: 'Jax',
    seed: 56002,
    personality: 'chilled-gm',
    engineMode: 'dnd',
    tabletopCreation: true,
  });
  return stampOpening(state);
}

function cardPlace(state: GameState): string {
  const place = state.openingEstablishment?.card?.place?.trim() ?? '';
  if (!place || isRoadLabel(place)) throw new Error(`fixture setup: no usable card place (${JSON.stringify(place)})`);
  return place;
}

async function pick(state: GameState, actionId: string): Promise<GameState> {
  const chip = (state.offeredPad?.chips ?? []).find((c) => c.actionId === actionId);
  if (!chip) throw new Error(`fixture setup: no ${actionId} on ${JSON.stringify(state.offeredPad?.chips)}`);
  const next = await resolveTurnHeadless(state, settings(), chip.label, { dryRun: false });
  expect(writerQueue.openRouterCalls).toBe(0);
  return next;
}

describe('brief 106 — the opening place is where the run began', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: LitRPG 56000 T1 travel keeps the card place, not the road label', async () => {
    resetWriterQueue();
    const opening = litrpg56000();
    const card = cardPlace(opening);
    expect(card).toBe('the stone outline of a building that is gone');
    expect(opening.currentLocation).toBe(card);
    const after = await pick(opening, 'exit:sp-hub-cathedral-close:travel');
    expect(after.currentLocation).toBe(ROAD);
    expect(after.circling?.openingPlace).toBe(card);
  });

  it('must-fail-first: tabletop 56002 T1 travel keeps the card place, not the road label', async () => {
    resetWriterQueue();
    const opening = tabletop56002();
    const card = cardPlace(opening);
    const after = await pick(opening, 'exit:ck-hub-inn:travel');
    expect(isRoadLabel(after.currentLocation)).toBe(true);
    expect(after.circling?.openingPlace).toBe(card);
  });

  it('a non-travel first turn (Look around) records the card place', async () => {
    resetWriterQueue();
    const opening = litrpg56000();
    const after = await pick(opening, 'INTENT_LOOK_AROUND');
    expect(after.circling?.openingPlace).toBe(cardPlace(opening));
  });

  it('must-fail-first: an old save holding the road label is cleared, and the next turn stamps the card place', async () => {
    resetWriterQueue();
    const opening = litrpg56000();
    const old: GameState = { ...opening, circling: { stale: {}, lastProgressTurn: 0, openingPlace: ROAD } };
    const repaired = applySaveRepair(old).state;
    expect(repaired.circling?.openingPlace).toBeUndefined();
    const after = await pick(repaired, 'INTENT_LOOK_AROUND');
    expect(after.circling?.openingPlace).toBe(cardPlace(opening));
  });
});
