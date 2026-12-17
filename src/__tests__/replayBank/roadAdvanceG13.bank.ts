/**
 * Queue g job g13: cursed-keep 56002 walker stayed on the road talking to the camp.
 * Diagnosis: Walk on (`journey:onward`) advances past a camp meeting (and after Approach);
 * Talk/Approach do not. The stretch offers Walk on, not "push on" (push-on is Extended Travel).
 * No engine fault — guard the contract so a stuck Walk on would fail loud.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { TALKING_RANGE_FT } from '../../game/hereSpot';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { journeyPadChips } from '../../game/travelJourney';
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

function openRoad(): Promise<GameState> {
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
  if (!travel) throw new Error('no Travel toward Greyhollow Inn chip');
  return resolveTurnHeadless(open, settings(), travel.label, { dryRun: true });
}

function chip(state: GameState, test: (c: { label: string; actionId: string }) => boolean): { label: string; actionId: string } {
  const hit = (state.offeredPad?.chips ?? []).find(test);
  if (!hit) throw new Error(`missing chip; pad=${JSON.stringify(state.offeredPad?.chips ?? [])}`);
  return hit;
}

describe('queue g13 — Walk on advances past a camp meeting', () => {
  beforeAll(() => installNodeShims());

  it('must-hold: Walk on from the camp stretch arrives at Greyhollow Inn', async () => {
    const road = await openRoad();
    expect(road.journey?.encounter?.kind).toBe('camp');
    expect(road.currentLocation).toMatch(/road/i);
    const walk = chip(road, (c) => c.actionId === 'journey:onward');
    expect(walk.label).toMatch(/^Walk on$/i);
    expect((road.offeredPad?.chips ?? []).some((c) => /^push on/i.test(c.label))).toBe(false);
    const next = await resolveTurnHeadless(road, settings(), walk.label, { dryRun: true });
    expect(next.currentLocation).toBe('Greyhollow Inn');
    expect(next.journey).toBeFalsy();
  }, 120_000);

  it('must-hold: after Approach the camp, Walk on still arrives', async () => {
    let road = await openRoad();
    expect(road.journey?.encounter?.kind).toBe('camp');
    if (typeof road.journey?.encounter?.distanceFt === 'number') {
      road = {
        ...road,
        journey: {
          ...road.journey!,
          encounter: { ...road.journey!.encounter!, distanceFt: Math.min(road.journey!.encounter!.distanceFt!, TALKING_RANGE_FT) },
        },
      };
      const chips = journeyPadChips(road);
      road = { ...road, offeredPad: { turn: road.turn ?? 0, choices: chips.map((c) => c.label), chips } };
    }
    const approach = chip(road, (c) => c.actionId === 'journey:meeting:camp:approach');
    const afterTalk = await resolveTurnHeadless(road, settings(), approach.label, { dryRun: true });
    expect(afterTalk.currentLocation).toMatch(/road/i);
    expect(afterTalk.journey?.legsDone).toBe(road.journey?.legsDone);
    const walk = chip(afterTalk, (c) => c.actionId === 'journey:onward');
    const next = await resolveTurnHeadless(afterTalk, settings(), walk.label, { dryRun: true });
    expect(next.currentLocation).toBe('Greyhollow Inn');
    expect(next.journey).toBeFalsy();
  }, 120_000);
});
