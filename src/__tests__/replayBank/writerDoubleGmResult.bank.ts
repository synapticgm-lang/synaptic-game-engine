/**
 * Brief 65 — replay-bank writer double must return the live GmResult shape
 * (`processGmCompletion`), not a hand-built `{ text, systemLog }`.
 *
 * Must fail before the double fix (missing rolls / imagePrompt → catch path);
 * must pass after: callGm returns arrays, and one headless turn commits offeredPad
 * at the new turn (success path; catch path via keepGmReplyAfterClientError does not).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as aiService from '../../game/aiService';
import { createDefaultSettings } from '../../game/defaults';
import { buildNewGameState, stampOpening } from '../../game/fateAutoplay';
import { resolveTurnHeadless } from '../../game/resolveTurn';
import { enableAutoplayTestLab } from '../../game/testLab';
import { setActiveSubscriptionTier } from '../../game/subscriptionTiers';
import type { GameState, Settings } from '../../game/types';
import { resetWriterQueue, writerQueue } from './writerQueue';

vi.mock('../../game/aiService', async (orig) => (await import('./writerQueue')).mockAiService(await orig()));

const SEARCH = 'Search the area';
const SEED = 56000;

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

function litrpgSeed56000Opening(): GameState {
  enableAutoplayTestLab('free');
  setActiveSubscriptionTier('free');
  const { state: raw } = buildNewGameState({
    bibleId: 'summoned-pact',
    characterName: 'Jax',
    seed: SEED,
    personality: 'cold-system',
    engineMode: 'litrpg',
  });
  return stampOpening(raw);
}

describe('brief 65 writer double returns live GmResult', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('mocked callGm returns processGmCompletion shape (rolls + imagePrompt)', async () => {
    resetWriterQueue();
    const state = { engineMode: 'litrpg' as const };
    const result = await aiService.callGm(state as GameState, 'ACTION ID: look\nLocation: place:Test.', baseSettings());
    expect(Array.isArray(result.rolls)).toBe(true);
    expect(result.imagePrompt === null || Array.isArray(result.imagePrompt)).toBe(true);
    expect(writerQueue.openRouterCalls).toBe(0);
  });

  it('one headless Search commits offeredPad.turn (success path, not keepGmReply catch)', async () => {
    resetWriterQueue();
    const state = litrpgSeed56000Opening();
    const after = await resolveTurnHeadless(state, baseSettings(), SEARCH, { dryRun: false });
    expect(writerQueue.openRouterCalls).toBe(0);
    // Catch path (missing rolls → keepGmReplyAfterClientError) advances turn but leaves
    // offeredPad.turn on the prior pad (before: pad.turn=1, state.turn=2).
    // Success path / fail-loud Try again both stamp offeredPad.turn to match state.turn.
    expect(after.offeredPad).toBeTruthy();
    expect(after.offeredPad!.turn).toBe(after.turn);
    // Writer was hit (payload recorded) — Silent skip never reaches the double.
    expect(writerQueue.payloads.length).toBeGreaterThan(0);
  });
});
