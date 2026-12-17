/**
 * Queue g job g9: D-107 — road legs have nobody. On cursed-keep 56002 the first Travel toward Greyhollow Inn
 * seats the camp party through ephemeral `road:` present rows, then `ensureNpcSheet` minted permanent
 * `town-*` records at "On the road between places" (Edda Coyne and the rest).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { isRoadLabel, isTripHere, UNDERWAY_HERE } from '../../game/travelJourney';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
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

const settings = (): Settings =>
  ({ ...createDefaultSettings(), subscriptionTier: 'free', classicMemorableImages: false, visualMode: 'classic' }) as Settings;

function fresh(): GameState {
  resetWriterQueue();
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  return stampOpening(
    buildNewGameState({
      bibleId: 'cursed-keep',
      characterName: 'Jax',
      seed: 56002,
      personality: 'chilled-gm',
      engineMode: 'dnd',
    }).state,
  );
}

function townOnRoad(state: GameState) {
  return (state.npcMemories ?? []).filter((m) => {
    if (!String(m.npcId || '').startsWith('town-')) return false;
    const loc = (m.location ?? '').trim();
    return !loc || isRoadLabel(loc) || isTripHere(state, loc) || loc === UNDERWAY_HERE;
  });
}

describe('queue g9 — road legs mint no town-* townsfolk (D-107 / D-121)', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: cursed-keep 56002 Travel toward the inn leaves no town-* on the road', async () => {
    const open = fresh();
    const travel = (open.offeredPad?.chips ?? []).find((c) => c.actionId === 'exit:ck-hub-inn:travel');
    expect(travel, JSON.stringify(open.offeredPad?.chips ?? [])).toBeTruthy();
    const road = await resolveTurnHeadless(open, settings(), travel!.label, { dryRun: true });
    expect(road.currentLocation).toMatch(/road|between places/i);
    expect(road.journey && road.journey.legsDone < road.journey.legsTotal).toBe(true);
    expect(townOnRoad(road).map((m) => `${m.npcId}@${m.location}`)).toEqual([]);
  }, 120_000);
});
