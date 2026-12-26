/**
 * Live resolveTurn / writer-packet guards for the DeepSeek 1214 root causes.
 * Offline writer double only — no OpenRouter calls.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from './defaults';
import { buildNewGameState, stampOpening } from './fateAutoplay';
import { resolveTurnHeadless } from './resolveTurn';
import { enableAutoplayTestLab } from './testLab';
import { setActiveSubscriptionTier } from './subscriptionTiers';
import { pinDice } from './seededRng';
import { mulberry32 } from './fatePick';
import type { GameState, Settings } from './types';
import { writerQueue } from '../__tests__/replayBank/writerQueue';

vi.mock('./aiService', async (orig) => (await import('../__tests__/replayBank/writerQueue')).mockAiService(await orig()));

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

function settings(): Settings {
  return {
    ...createDefaultSettings(),
    subscriptionTier: 'free',
    classicMemorableImages: false,
    visualMode: 'classic',
  } as Settings;
}

function lastGm(state: GameState) {
  return [...(state.log ?? [])].reverse().find((e) => e.role === 'gm');
}

describe('resolveTurn live path — DeepSeek 1214 root causes', () => {
  beforeAll(() => {
    installNodeShims();
  });

  it('tabletop Search the area logs one Investigation result', { timeout: 60_000 }, async () => {
    pinDice(mulberry32(56002 ^ 0xd1ce5));
    enableAutoplayTestLab('free');
    setActiveSubscriptionTier('free');
    const { state: raw } = buildNewGameState({
      bibleId: 'cursed-keep',
      characterName: 'Jax',
      seed: 56002,
      personality: 'chilled-gm',
      engineMode: 'dnd',
      tabletopCreation: true,
    });
    let state = stampOpening(raw);
    const search = (state.offeredPad?.chips ?? []).find((c) => /search/i.test(c.label))?.label ?? 'Search the area';
    state = await resolveTurnHeadless(state, settings(), search, { dryRun: false });
    const log = (lastGm(state)?.systemLog ?? []).join('\n');
    const investigation = log.split('\n').filter((l) => /Investigation/i.test(l) && /d20|vs DC|FAILURE|SUCCESS/i.test(l));
    expect(investigation.length, log).toBeLessThanOrEqual(1);
    expect(writerQueue.openRouterCalls).toBe(0);
  });

  it('LitRPG travel packet after a mid-road turn-back never says the unreached close was left', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(56000 ^ 0xd1ce5));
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
    const travel = (state.offeredPad?.chips ?? []).find((c) => /^Travel toward /.test(c.label));
    if (!travel) return;
    state = await resolveTurnHeadless(state, settings(), travel.label, { dryRun: false });
    if (!state.journey) return;
    const aimed = state.journey.aimedToward ?? state.journey.to;
    const origin = state.journey.origin ?? state.journey.from;
    const back = (state.offeredPad?.chips ?? []).find((c) => /^Turn back toward /.test(c.label))?.label
      ?? `Turn back toward ${origin}`;
    const before = writerQueue.payloads.length;
    state = await resolveTurnHeadless(state, settings(), back, { dryRun: false });
    const packet = writerQueue.payloads[before] ?? '';
    expect(packet).toMatch(/never reached|was not departed|reversing/i);
    expect(packet).toMatch(new RegExp(`${aimed} was never reached`, 'i'));
    expect(state.sceneFacts?.roadProvenance?.reachedDestination ?? false).toBe(false);
  });

  it('active travel packet narrates walking, not standing still', { timeout: 90_000 }, async () => {
    pinDice(mulberry32(56000 ^ 0xd1ce5));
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
    const travel = (state.offeredPad?.chips ?? []).find((c) => /^Travel toward |^Walk on/.test(c.label));
    if (!travel) return;
    const before = writerQueue.payloads.length;
    state = await resolveTurnHeadless(state, settings(), travel.label, { dryRun: false });
    const packet = writerQueue.payloads[before] ?? '';
    expect(packet).toMatch(/walked this turn|active travel/i);
    expect(packet).not.toMatch(/where Jax was,/);
    expect(packet).toMatch(/where Jax walked this turn/);
    expect(writerQueue.openRouterCalls).toBe(0);
  });
});
