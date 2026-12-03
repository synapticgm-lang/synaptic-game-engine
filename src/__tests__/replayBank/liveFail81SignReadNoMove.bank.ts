/**
 * Brief 81 fault H2 — an arrival on a non-move pick.
 * Built from the 80 default walk, LitRPG summoned-pact 56000: T11 travels toward Contract Hall, T12 and T14 pick
 * `Read the signs of the sealed package` (typed verb `read`) and T13 `Reach into the pocket`. The T14 pad
 * showed the PC already at Contract Hall, and no page narrated the arrival. Reading a sign on the road does not
 * walk the road: only an onward pick moves the PC.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { mulberry32 } from '../../game/fatePick';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { pinDice } from '../../game/seededRng';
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

function baseSettings(): Settings {
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

/** 80-real-prose-walk-default.md litrpg (56000) picks T1-T14. */
const PICKS: string[] = ["Travel toward Cathedral Close","Reach into the pocket","Walk on","Wait","Travel toward Contract Hall","Search the area","Look around","Reach into the pocket","Turn back toward Cathedral Close","Reach into the pocket","Travel toward Contract Hall","Read the signs of the sealed package","Reach into the pocket","Read the signs of the sealed package"];
const READ_SIGN = 'Read the signs of the sealed package';

describe('brief 81 fault H2 — a sign read on the road is not a move', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('must-fail-first: default LitRPG 56000 T12/T14 Read the signs — the PC is still on the road to Contract Hall', async () => {
    resetWriterQueue();
    pinDice(mulberry32(56000 ^ 0xd1ce5));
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
    let state: GameState = stampOpening(raw);
    for (const [i, pick] of PICKS.entries()) {
      const onPad = (state.offeredPad?.chips ?? []).some((c) => c.label === pick);
      expect(onPad, `fixture setup: T${i + 1} "${pick}" on the pad`).toBe(true);
      const before = state.journey;
      state = await resolveTurnHeadless(state, settings, pick, { dryRun: false });
      if (i >= 11 && pick === READ_SIGN) {
        expect(state.currentLocation, `T${i + 1} ${pick}`).not.toBe('Contract Hall');
        expect(state.journey?.legHoursSpent ?? 0, `T${i + 1} road time`).toBe(before?.legHoursSpent ?? 0);
      }
    }
  }, 300_000);
});
