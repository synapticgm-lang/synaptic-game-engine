/**
 * Queue g job g10: "a camp" must not be a present person on the road's reference list.
 * Root: `scenePresence` seated the camp kind-label beside the leader (ROAD_GROUP_KINDS).
 * Keep brief 109 whole-word harvest matching unchanged.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { TALKING_RANGE_FT } from '../../game/hereSpot';
import { peopleHere } from '../../game/scenePresence';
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

function inRange(state: GameState): GameState {
  const j = state.journey;
  const e = j?.encounter;
  if (!j || !e || typeof e.distanceFt !== 'number') return state;
  return {
    ...state,
    journey: { ...j, encounter: { ...e, distanceFt: Math.min(e.distanceFt, TALKING_RANGE_FT) } },
  };
}

describe('queue g10 — a camp is not a present person (D-122)', () => {
  beforeAll(() => installNodeShims());

  it('must-fail-first: cursed-keep 56002 in-range camp does not seat "a camp" as a person', async () => {
    resetWriterQueue();
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const open = stampOpening(
      buildNewGameState({
        bibleId: 'cursed-keep',
        characterName: 'Jax',
        seed: 56002,
        personality: 'chilled-gm',
        engineMode: 'dnd',
      }).state,
    );
    const travel = (open.offeredPad?.chips ?? []).find((c) => c.actionId === 'exit:ck-hub-inn:travel');
    expect(travel).toBeTruthy();
    const road = await resolveTurnHeadless(open, settings(), travel!.label, { dryRun: true });
    expect(road.journey?.encounter?.kind).toBe('camp');
    const close = inRange(road);
    expect(close.journey!.encounter!.distanceFt!).toBeLessThanOrEqual(TALKING_RANGE_FT);
    const names = peopleHere(close).map((n) => n.toLowerCase());
    expect(names, JSON.stringify(names)).not.toContain('a camp');
    const personRefs = (close.completedEvent?.refEnum ?? [])
      .filter((r) => r.klass === 'person')
      .map((r) => r.display.toLowerCase());
    // Rebuild refs as the next turn would: peopleHere drives present: person rows.
    expect(personRefs.filter((d) => d === 'a camp')).toEqual([]);
    expect(names.some((n) => n === 'a camp')).toBe(false);
  }, 120_000);
});
