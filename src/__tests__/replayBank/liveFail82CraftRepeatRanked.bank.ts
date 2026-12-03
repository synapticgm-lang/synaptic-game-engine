/**
 * Brief 82 H — no craft starve (10c). A repeated craft chip is ranked lower, never removed (John, 27 Nov).
 * isCraftStarvedPad removed Look around from the pad after a second look, and Wait took its slot.
 * Live path: DnD cursed-keep 56002, dice pinned from the walk seed.
 */
import { describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { mulberry32 } from '../../game/fatePick';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { pinDice } from '../../game/seededRng';
import { isStorytellerRetryPage } from '../../game/openingWriterNotes';
import { resolveOfferedChoices } from '../../game/playTranscript';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const SEED = 56002;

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

const settings = { ...createDefaultSettings(), classicMemorableImages: false, visualMode: 'classic' } as Settings;

async function play(state: GameState, label: string): Promise<GameState> {
  writerQueue.payloads = [];
  writerQueue.text = '';
  return resolveTurnHeadless(state, settings, label, { dryRun: false });
}

const padLabels = (s: GameState) => (s.offeredPad?.chips ?? []).map((c) => c.label);

describe('82 H — a repeated craft chip stays on the pad, ranked lower', () => {
  it('DnD 56002 T3: after a repeat look, the ranked candidates still hold Look around below the fresh travel; the pad is exactly 3', async () => {
    installNodeShims();
    resetWriterQueue();
    pinDice(mulberry32(SEED ^ 0xd1ce5));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const { state: raw } = buildNewGameState({
      bibleId: 'cursed-keep',
      characterName: 'Jax',
      seed: SEED,
      personality: 'chilled-gm',
      engineMode: 'dnd',
      tabletopCreation: true,
    });
    let state = stampOpening(raw);
    for (const label of ['Search the area', 'Look around']) {
      expect(padLabels(state)).toContain(label);
      state = await play(state, label);
      expect(isStorytellerRetryPage(state)).toBe(false);
    }
    // Brief 83 S5: the ranked candidate list the count owner slices from, then the committed 3.
    const ranked = resolveOfferedChoices({ ...state, offeredPad: null });
    const look = ranked.indexOf('Look around');
    expect(look, ranked.join(' / ')).toBeGreaterThanOrEqual(0);
    for (const fresh of ranked.filter((l) => /^Travel toward /.test(l))) {
      expect(ranked.indexOf(fresh), ranked.join(' / ')).toBeLessThan(look);
    }
    expect(padLabels(state), padLabels(state).join(' / ')).toHaveLength(3);
  }, 180_000);
});
