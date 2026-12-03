/**
 * Brief 82 G — LitRPG 56034 T16: the System class offer owned the bar, but its chips were labels with no
 * source, so the committed pad had no `Choose Druid` chip and the click failed `missing-action-id` → Try again.
 * Live path: 56034 with the tutorial ended (as at 78-fatepick-probe-56034.txt T16), the offer opened by
 * settleClassChoice and committed by commitOfferedTurn, then the click through resolveTurnHeadless. The probe's own
 * T1–T15 picks no longer reach T16 on this tree (T1 `Travel toward Cinderflow Road` is not on today's pad).
 */
import { describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { mulberry32 } from '../../game/fatePick';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { pinDice } from '../../game/seededRng';
import { isStorytellerRetryPage } from '../../game/openingWriterNotes';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import { isClassOfferOpen, settleClassChoice } from '../../game/rules/characterClass';
import { commitOfferedTurn } from '../../game/playTranscript';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const SEED = 56034;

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

async function atTheOffer(): Promise<GameState> {
  installNodeShims();
  resetWriterQueue();
  pinDice(mulberry32(SEED ^ 0xd1ce5));
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw } = buildNewGameState({
    bibleId: 'summoned-pact',
    characterName: 'Jax',
    seed: SEED,
    personality: 'cold-system',
    engineMode: 'litrpg',
  });
  const stamped = stampOpening(raw);
  const ended = { ...stamped, tutorialProgress: { ...(stamped.tutorialProgress ?? {}), fullStatusUnlocked: true } } as GameState;
  const offered = settleClassChoice(ended, 'Look around').state;
  expect(isClassOfferOpen(offered)).toBe(true);
  return commitOfferedTurn({ ...offered, offeredPad: null });
}

describe('82 G — the class offer is typed chips on the committed pad', () => {
  it('56034 T16 Choose Druid takes the class and commits a page, not Try again', async () => {
    const before = await atTheOffer();
    const druid = (before.offeredPad?.chips ?? []).find((c) => c.label === 'Choose Druid');
    expect(druid?.actionId).toBe('class:druid');
    const after = await play(before, 'Choose Druid');
    expect(isStorytellerRetryPage(after)).toBe(false);
    expect(after.character?.classId).toBe('druid');
    expect(after.turn).toBe(before.turn + 1);
  }, 180_000);
});
